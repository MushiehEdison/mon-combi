import React from 'react';
import { AppText, Button, Screen } from '@/components/base';
import i18n from '@/i18n';
import { spacing } from '@/theme/tokens';

type Props = React.PropsWithChildren;
type State = { failed: boolean };

export class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Erreur inattendue dans l’application.', error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <Screen style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.x5, gap: spacing.x4 }}>
          <AppText variant="title">{i18n.t('common.errorBoundary.title')}</AppText>
          <AppText style={{ textAlign: 'center' }}>{i18n.t('common.errorBoundary.body')}</AppText>
          <Button onPress={() => this.setState({ failed: false })}>{i18n.t('common.errorBoundary.retry')}</Button>
        </Screen>
      );
    }
    return this.props.children;
  }
}
