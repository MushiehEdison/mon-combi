export type RoutingCoordinate = { latitude: number; longitude: number };
export type OpenRouteServiceMode = 'walking' | 'driving';
export type OpenRouteServiceStep = {
  instruction: string;
  streetName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuverType: string;
};
export type OpenRouteServiceOption = {
  coordinates: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
  steps: OpenRouteServiceStep[];
};
export type OpenRouteServiceResponse = OpenRouteServiceOption & { alternatives: OpenRouteServiceOption[] };
export type OpenRouteServiceFailureKind = 'http_status' | 'timeout' | 'parse_error' | 'network_error';

export class OpenRouteServiceError extends Error {
  constructor(readonly kind: OpenRouteServiceFailureKind, readonly status?: number) {
    super(kind === 'http_status' ? `http_status_${status}` : kind);
    this.name = 'OpenRouteServiceError';
  }
}

const REQUEST_TIMEOUT_MS = 15_000;

export async function fetchOpenRouteServiceRoute(
  coordinates: RoutingCoordinate[],
  mode: OpenRouteServiceMode,
  apiKey: string,
  signal?: AbortSignal,
): Promise<OpenRouteServiceResponse> {
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  const abortRequest = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', abortRequest, { once: true });

  try {
    const profile = mode === 'walking' ? 'foot-walking' : 'driving-car';
    const requestRoute = async (alternative: boolean): Promise<OpenRouteServiceOption[]> => {
      let response: Response;
      try {
        response = await fetch(`https://api.openrouteservice.org/v2/directions/${profile}/geojson`, {
          method: 'POST',
          headers: { Authorization: apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            coordinates: coordinates.map(({ longitude, latitude }) => [longitude, latitude]),
            instructions: true,
            instructions_format: 'text',
            language: 'fr',
            ...(alternative ? { alternative_routes: { target_count: 2, share_factor: 0.6, weight_factor: 1.4 } } : {}),
          }),
          signal: controller.signal,
        });
      } catch (error) {
        if (timedOut) throw new OpenRouteServiceError('timeout');
        if (signal?.aborted) throw error;
        throw new OpenRouteServiceError('network_error');
      }

      if (!response.ok) {
        if (alternative && (response.status === 400 || response.status === 422)) return requestRoute(false);
        throw new OpenRouteServiceError('http_status', response.status);
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        if (timedOut) throw new OpenRouteServiceError('timeout');
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        throw new OpenRouteServiceError('parse_error');
      }
      if (typeof payload !== 'object' || payload === null || !('features' in payload) || !Array.isArray(payload.features)) {
        throw new OpenRouteServiceError('parse_error');
      }
      try {
        return payload.features.map(parseFeature);
      } catch {
        throw new OpenRouteServiceError('parse_error');
      }
    };

    const features = await requestRoute(mode === 'driving');
    const primary = features[0];
    if (!primary || primary.coordinates.length < 2) throw new OpenRouteServiceError('parse_error');
    return { ...primary, alternatives: features.slice(1, 2) };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abortRequest);
  }
}

function parseFeature(value: unknown): OpenRouteServiceOption {
  if (typeof value !== 'object' || value === null || !('geometry' in value) || !('properties' in value)) {
    throw new Error('invalid_feature');
  }
  const feature = value as {
    geometry?: { coordinates?: unknown };
    properties?: { summary?: { distance?: unknown; duration?: unknown }; segments?: unknown };
  };
  const rawCoordinates = feature.geometry?.coordinates;
  const summary = feature.properties?.summary;
  if (!Array.isArray(rawCoordinates) || rawCoordinates.length < 2
    || typeof summary?.distance !== 'number' || !Number.isFinite(summary.distance) || summary.distance < 0
    || typeof summary.duration !== 'number' || !Number.isFinite(summary.duration) || summary.duration < 0) {
    throw new Error('invalid_feature');
  }
  const routeCoordinates = rawCoordinates.map((coordinate): [number, number] => {
    if (!Array.isArray(coordinate) || coordinate.length < 2
      || typeof coordinate[0] !== 'number' || typeof coordinate[1] !== 'number'
      || !Number.isFinite(coordinate[0]) || !Number.isFinite(coordinate[1])
      || coordinate[0] < -180 || coordinate[0] > 180 || coordinate[1] < -90 || coordinate[1] > 90) {
      throw new Error('invalid_coordinate');
    }
    return [coordinate[0], coordinate[1]];
  });
  return {
    coordinates: routeCoordinates,
    distanceMeters: summary.distance,
    durationSeconds: summary.duration,
    steps: parseSteps(feature.properties?.segments),
  };
}

function parseSteps(segments: unknown): OpenRouteServiceStep[] {
  if (!Array.isArray(segments)) return [];
  return segments.flatMap((segment): OpenRouteServiceStep[] => {
    if (typeof segment !== 'object' || segment === null || !('steps' in segment) || !Array.isArray(segment.steps)) return [];
    return segment.steps.flatMap((value: unknown): OpenRouteServiceStep[] => {
      if (typeof value !== 'object' || value === null) return [];
      const step = value as { instruction?: unknown; name?: unknown; distance?: unknown; duration?: unknown; type?: unknown };
      if (typeof step.instruction !== 'string' || typeof step.distance !== 'number' || !Number.isFinite(step.distance) || step.distance < 0
        || typeof step.duration !== 'number' || !Number.isFinite(step.duration) || step.duration < 0) return [];
      return [{
        instruction: step.instruction,
        streetName: typeof step.name === 'string' ? step.name : '',
        distanceMeters: step.distance,
        durationSeconds: step.duration,
        maneuverType: typeof step.type === 'number' ? String(step.type) : 'unknown',
      }];
    });
  });
}
