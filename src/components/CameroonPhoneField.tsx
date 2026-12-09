import type { TextInputProps } from 'react-native';
import { TextField } from '@/components/base';
import { formatCameroonPhoneInput } from '@/utils/phone';

type CameroonPhoneFieldProps = Omit<TextInputProps, 'value' | 'onChangeText'> & {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
};

export function CameroonPhoneField({ onChangeText, ...props }: CameroonPhoneFieldProps) {
  return (
    <TextField
      {...props}
      prefix="+237"
      keyboardType="phone-pad"
      onChangeText={(value) => onChangeText(formatCameroonPhoneInput(value))}
    />
  );
}
