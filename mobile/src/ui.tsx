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

// Unified palette matching https://green-taxi.ge (src/components/public.css)
export const green = '#00533e',
  pine = '#073b2a',
  action = '#00533e',
  mint = '#d9f0df',
  selected = '#eaf4e9',
  ink = '#142c23',
  gray = '#607167',
  line = '#d6e2d6',
  cardBorder = '#ccdccc',
  fog = '#ffffff';

const faces = {
  regular: 'FiraGO',
  semi: 'FiraGOSemi',
  bold: 'FiraGOBold',
  title: 'FiraGOBold',
  action: 'FiraGOSemi',
} as const;

export function T({ style, weight = 'regular', ...p }: TextProps & { weight?: keyof typeof faces }) {
  const { lang } = useLanguage();
  const face = lang !== 'ka' && (weight === 'title' || weight === 'bold') ? 'InterBold' : faces[weight];
  return <Text {...p} style={[{ fontFamily: face, color: ink, fontSize: 15 }, style]} />;
}

export function Tap({ style, disabledOpacity = 0.5, ...props }: PressableProps & { disabledOpacity?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      style={(p) => [
        typeof style === 'function' ? style(p) : style,
        { opacity: props.disabled ? disabledOpacity : p.pressed ? 0.78 : 1 },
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
          minHeight: 54,
          borderRadius: 11,
          justifyContent: 'center',
          paddingHorizontal: 16,
          borderWidth: 1,
          borderColor: action,
        },
      ]}
    >
      {call && <Phone color="white" size={19} />}
      <T weight="title" style={{ fontSize: 16, color: 'white', flexShrink: 1, textAlign: 'center' }}>
        {title}
      </T>
      {!call && <ArrowRight color="white" size={19} />}
    </Tap>
  );
}

export function PhoneButton() {
  return <Button title={officeLabel} call press={() => void Linking.openURL(office)} />;
}

export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f5f8f3' }}>
      <ScrollView contentContainerStyle={s.page}>
        <T
          accessibilityRole="header"
          weight="title"
          style={{ fontSize: 22, lineHeight: 30, color: pine, letterSpacing: -0.3 }}
        >
          {title}
        </T>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  split: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  page: {
    paddingHorizontal: 18,
    paddingVertical: 20,
    gap: 14,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  card: {
    backgroundColor: fog,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: cardBorder,
    boxShadow: '0px 8px 22px rgba(18, 59, 33, 0.06)',
    gap: 12,
  },
  title: { fontSize: 16, fontFamily: 'FiraGOBold', color: pine },
  text: { lineHeight: 22, color: gray },
  link: { fontFamily: 'FiraGOSemi', color: green, fontSize: 14 },
  error: { color: '#a63b2f', lineHeight: 21 },
});
