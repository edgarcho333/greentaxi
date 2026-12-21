import { type ReactNode } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextProps,
  type PressableProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight, Phone } from 'lucide-react-native';
import { useLanguage } from './language';
import { office, officeLabel } from './api';

export const green = '#137522',
  pine = '#063f20',
  action = '#10651d',
  mint = '#d7f59a',
  selected = '#e6f8cb',
  ink = '#151a12',
  gray = '#536051',
  fog = '#fffdfa';
const faces = {
  regular: 'FiraGO',
  semi: 'FiraGOSemi',
  bold: 'FiraGOBold',
  title: 'BPG',
  action: 'BPG',
} as const;
export function T({ style, weight = 'regular', ...p }: TextProps & { weight?: keyof typeof faces }) {
  const { lang } = useLanguage();
  const face = lang !== 'ka' && faces[weight] === 'BPG' ? 'InterBold' : faces[weight];
  return <Text {...p} style={[{ fontFamily: face, color: ink, fontSize: 15 }, style]} />;
}
export function Tap({ style, disabledOpacity = 0.5, ...props }: PressableProps & { disabledOpacity?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      style={(p) => [
        typeof style === 'function' ? style(p) : style,
        { opacity: props.disabled ? disabledOpacity : p.pressed ? 0.68 : 1 },
      ]}
    />
  );
}
export function Button({
  title,
  label,
  press,
  disabled = false,
  call = false,
}: {
  title: string;
  label?: string;
  press: () => void;
  disabled?: boolean;
  call?: boolean;
}) {
  return (
    <Tap
      accessibilityLabel={label ?? title}
      disabled={disabled}
      onPress={press}
      style={[
        s.row,
        {
          backgroundColor: action,
          minHeight: 55,
          borderRadius: 16,
          justifyContent: 'center',
          paddingHorizontal: 12,
        },
      ]}
    >
      {call && <Phone color="white" size={20} />}
      <T weight="title" style={{ fontSize: 17, color: 'white', flexShrink: 1, textAlign: 'center' }}>
        {title}
      </T>
      {!call && <ArrowRight color="white" size={21} />}
    </Tap>
  );
}
export function PhoneButton() {
  return <Button title={officeLabel} call press={() => void Linking.openURL(office)} />;
}
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#faf6f2' }}>
      <ScrollView contentContainerStyle={s.page}>
        <T accessibilityRole="header" weight="title" style={{ fontSize: 20, lineHeight: 28, color: pine }}>
          {title}
        </T>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}
export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  split: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  page: {
    paddingHorizontal: 18,
    paddingVertical: 22,
    gap: 16,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  card: { backgroundColor: fog, padding: 16, borderRadius: 18, boxShadow: '0px 4px 10px #3b261c12', gap: 12 },
  title: { fontSize: 17, fontFamily: 'FiraGOBold' },
  text: { lineHeight: 23, color: gray },
  link: { fontFamily: 'FiraGOSemi', color: green, fontSize: 14 },
  error: { color: '#9A331F', lineHeight: 22 },
});
