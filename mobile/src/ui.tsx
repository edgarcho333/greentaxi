import { useState, type ReactNode } from 'react';
import {
  Animated,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextProps,
  type PressableProps,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { ArrowRight, Phone } from 'lucide-react-native';
import { useLanguage } from './language';
import { office, officeLabel } from './api';

// Flagship Green Taxi mobile palette: botanical emerald + crisp alabaster surfaces
export const green = '#0a6334',
  pine = '#053b22',
  action = '#095c31',
  mint = '#ccf5a5',
  selected = '#e8f6e8',
  ink = '#12231a',
  gray = '#5a6e61',
  line = '#e1eae0',
  fog = '#ffffff';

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

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Tactile spring press button respecting reduced motion */
export function Tap({
  style,
  disabledOpacity = 0.5,
  onPressIn,
  onPressOut,
  ...props
}: PressableProps & { disabledOpacity?: number }) {
  const [scale] = useState(() => new Animated.Value(1));
  const reduce = useReducedMotion();

  function springTo(toValue: number) {
    if (reduce || props.disabled) return;
    Animated.spring(scale, {
      toValue,
      speed: 36,
      bounciness: 5,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }

  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...props}
      onPressIn={(e) => {
        springTo(0.965);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        springTo(1);
        onPressOut?.(e);
      }}
      style={(p) => [
        (typeof style === 'function' ? style(p) : style) as StyleProp<ViewStyle>,
        {
          opacity: props.disabled ? disabledOpacity : p.pressed ? 0.9 : 1,
          transform: reduce ? undefined : [{ scale }],
        },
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
          borderRadius: 16,
          justifyContent: 'center',
          paddingHorizontal: 16,
          boxShadow: '0px 8px 18px -4px rgba(6, 72, 37, 0.28)',
        },
      ]}
    >
      {call && <Phone color="white" size={19} />}
      <T weight="title" style={{ fontSize: 16.5, color: 'white', flexShrink: 1, textAlign: 'center' }}>
        {title}
      </T>
      {!call && <ArrowRight color="white" size={20} />}
    </Tap>
  );
}

export function PhoneButton() {
  return <Button title={officeLabel} call press={() => void Linking.openURL(office)} />;
}

export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f3f6f2' }}>
      <ScrollView contentContainerStyle={s.page}>
        <T accessibilityRole="header" weight="title" style={{ fontSize: 21, lineHeight: 29, color: pine }}>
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
    gap: 15,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  card: {
    backgroundColor: fog,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: line,
    boxShadow: '0px 8px 22px -8px rgba(6, 58, 34, 0.08), 0px 2px 5px rgba(6, 58, 34, 0.03)',
    gap: 12,
  },
  title: { fontSize: 16.5, fontFamily: 'FiraGOBold', color: pine },
  text: { lineHeight: 22.5, color: gray },
  link: { fontFamily: 'FiraGOSemi', color: green, fontSize: 14 },
  error: { color: '#a53226', lineHeight: 21 },
});
