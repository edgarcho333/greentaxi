import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Check } from 'lucide-react-native';
import { languages, useLanguage, type Language } from './language';
import { Tap, green, line } from './ui';
import { artwork } from './artwork';
import order from '../assets/journey/order.json';

export const paper = '#f3f6f2';
export const center: ViewStyle = { alignItems: 'center', justifyContent: 'center' };
export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export const lift: ViewStyle = {
  backgroundColor: '#ffffff',
  boxShadow: '0px 6px 16px -6px rgba(6, 58, 34, 0.10), 0px 1px 4px rgba(6, 58, 34, 0.04)',
  borderColor: line,
  borderWidth: 1,
  borderRadius: 16,
};

export function useSize() {
  const { width, height } = useWindowDimensions();
  const { left, right, top } = useSafeAreaInsets();
  const w = Math.min(width - left - right, 440);
  const small = w <= 365;
  const short = height < 740;
  return { w, small, short, top, u: w / 426 };
}

// Refined botanical emerald gradients
const fills = {
  leaf: ['#1b8b42', '#0d6835', '#064825'],
  hour: ['#18823e', '#0b5e30', '#064423'],
  pale: ['#f3fbf0', '#e5f5e2'],
  road: ['#198443', '#0c6033', '#054424', '#032f19'],
};

export function Gradient({ tone, radius = 16 }: { tone: keyof typeof fills; radius?: number }) {
  const id = 'leaf' + useId().replace(/[^a-z0-9]/gi, '');
  const colors = fills[tone];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0%" y1="0%" x2="36%" y2="100%">
            {colors.map((color, i) => (
              <Stop key={color} offset={i / (colors.length - 1)} stopColor={color} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function Flag({ code, width }: { code: Language; width: number }) {
  return (
    <View
      style={{
        width,
        height: (width * 2) / 3,
        borderRadius: Math.max(2.5, width * 0.14),
        overflow: 'hidden',
        backgroundColor: 'white',
        borderWidth: 0.5,
        borderColor: 'rgba(0,0,0,0.08)',
      }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 60 40">
        {code === 'ka' ? (
          <G fill="#e30613">
            <Path d="M26 0h8v16h26v8H34v16h-8V24H0v-8h26Z" />
            {[
              [13, 8],
              [47, 8],
              [13, 32],
              [47, 32],
            ].map(([x, y]) => (
              <Path
                key={x + '-' + y}
                transform={`translate(${x} ${y}) scale(2)`}
                d="M-2.1-.8Q0-.4 2.1-.8V.8Q0 .4 -2.1.8ZM-.8-2.1Q-.4 0 -.8 2.1H.8Q.4 0 .8-2.1Z"
              />
            ))}
          </G>
        ) : code === 'en' ? (
          <G>
            <Rect width="60" height="40" fill="#063278" />
            <Path d="M0 0 60 40M60 0 0 40" stroke="white" strokeWidth="8" />
            <Path
              fill="#c8102e"
              d="M0 0 30 20H25.2L0 3.2ZM60 0 30 20V16.8L55.2 0ZM60 40 30 20H34.8L60 36.8ZM0 40 30 20V23.2L4.8 40Z"
            />
            <Path d="M30 0v40M0 20h60" stroke="white" strokeWidth="13" />
            <Path d="M30 0v40M0 20h60" stroke="#c8102e" strokeWidth="8" />
          </G>
        ) : (
          <G>
            <Rect width="60" height="14" y="13" fill="#1244ac" />
            <Rect width="60" height="14" y="26" fill="#da2926" />
          </G>
        )}
      </Svg>
    </View>
  );
}

/** Sunlit illustrated hero banner with subtle scroll-linked parallax */
export function Cover({ scrollY }: { scrollY?: Animated.Value }) {
  const { u, short, small, top } = useSize();
  const { lang, change } = useLanguage();
  const reduce = useReducedMotion();
  const logo = (short ? 170 : small ? 174 : 182) * u;

  const parallax =
    scrollY && !reduce
      ? {
          transform: [
            {
              translateY: scrollY.interpolate({
                inputRange: [-80, 0, 220],
                outputRange: [-24, 0, 62],
                extrapolate: 'clamp',
              }),
            },
            {
              scale: scrollY.interpolate({
                inputRange: [-80, 0],
                outputRange: [1.1, 1],
                extrapolateRight: 'clamp',
              }),
            },
          ],
        }
      : undefined;

  return (
    <View style={{ height: (short ? 176 : 198) * u + top, backgroundColor: '#91d6fd', overflow: 'hidden' }}>
      <Animated.View style={[StyleSheet.absoluteFill, parallax]}>
        <Image
          source={artwork.cover}
          resizeMode="cover"
          blurRadius={5}
          style={{ position: 'absolute', width: '100%', height: 244 * u, bottom: -32 * u }}
        />
        <Image
          source={artwork.cover}
          resizeMode="cover"
          style={{ position: 'absolute', width: '100%', height: 214 * u, bottom: -4 * u }}
        />
      </Animated.View>

      <View
        style={{
          width: logo,
          height: (logo * 397) / 1578,
          overflow: 'hidden',
          mixBlendMode: 'multiply',
          top: (short ? 10 : 18) * u + top,
          left: 18 * u,
          position: 'absolute',
        }}
      >
        <Image
          source={artwork.logo}
          accessibilityLabel="Green Taxi"
          style={{ width: logo * 1.1242, height: logo * 0.5621, left: -logo * 0.0621, top: -logo * 0.1553 }}
        />
      </View>

      {/* Frosted glass language selector pill */}
      <View
        style={[
          row,
          {
            position: 'absolute',
            right: 16 * u,
            top: (short ? 10 : 18) * u + top,
            backgroundColor: 'rgba(255, 255, 255, 0.92)',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.95)',
            borderRadius: 14 * u,
            padding: 3 * u,
            gap: 2 * u,
            boxShadow: '0px 6px 16px rgba(5, 42, 24, 0.14)',
          },
        ]}
      >
        {languages.map((code, i) => {
          const active = lang === code;
          return (
            <Tap
              key={code}
              accessibilityLabel={['ქართული', 'English', 'Русский'][i]}
              accessibilityState={{ selected: active }}
              onPress={() => change(code)}
              hitSlop={{ top: 5, bottom: 5 }}
              style={[
                center,
                {
                  width: (small ? 40 : 38) * u,
                  height: (small ? 34 : 32) * u,
                  borderRadius: 10 * u,
                  backgroundColor: active ? '#e7f5e8' : 'transparent',
                  borderWidth: active ? 1.3 : 0,
                  borderColor: active ? green : 'transparent',
                },
              ]}
            >
              <Flag code={code} width={(small ? 24 : 23) * u} />
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

/** Pulsing emerald-tinted skeleton grid while departure times load */
export function ShimmerSlots({ u }: { u: number }) {
  const [pulse] = useState(() => new Animated.Value(0.42));
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.92, duration: 680, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(pulse, { toValue: 0.42, duration: 680, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduce]);

  return (
    <View style={[row, { flexWrap: 'wrap', columnGap: '2%', rowGap: 8 }]}>
      {Array.from({ length: 8 }).map((_, i) => (
        <Animated.View
          key={i}
          style={{
            width: '23.48%',
            height: Math.max(40, 42 * u),
            borderRadius: 13 * u,
            backgroundColor: '#e4eee3',
            borderWidth: 1,
            borderColor: '#d7e5d6',
            opacity: pulse,
          }}
        />
      ))}
    </View>
  );
}

/** Staggered fade + gentle rise entrance for time-slot pills */
export function StaggerSlot({ index, children }: { index: number; children: ReactNode }) {
  const [anim] = useState(() => new Animated.Value(0));
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) {
      anim.setValue(1);
      return;
    }
    const run = Animated.timing(anim, {
      toValue: 1,
      duration: 210,
      delay: Math.min(index, 12) * 24,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    run.start();
    return () => run.stop();
  }, [anim, index, reduce]);

  return (
    <Animated.View
      style={{
        width: '23.48%',
        opacity: anim,
        transform: reduce
          ? undefined
          : [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [7, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

export function Tick({ u, white = false, size = 19 }: { u: number; white?: boolean; size?: number }) {
  return (
    <View
      style={[
        center,
        {
          width: Math.max(17, size * u),
          height: Math.max(17, size * u),
          borderRadius: 20,
          backgroundColor: white ? 'rgba(255,255,255,0.95)' : green,
        },
      ]}
    >
      <Check color={white ? green : 'white'} size={Math.max(11, size * 0.66 * u)} strokeWidth={3} />
    </View>
  );
}

function Pin({ x, y }: { x: number; y: number }) {
  return (
    <Path
      transform={`translate(${x} ${y})`}
      fill="#b3f254"
      fillRule="evenodd"
      d="M12 1a8.4 8.4 0 0 1 8.4 8.5c0 4.7-5.8 11.4-7.5 13.1a1.2 1.2 0 0 1-1.8 0C9.4 20.9 3.6 14.2 3.6 9.5A8.4 8.4 0 0 1 12 1Zm0 4.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"
    />
  );
}

/** Signature illustrated road + animated taxi CTA with subtle periodic shimmer sweep */
export function BookButton({
  disabled,
  send,
  busy,
  title,
}: {
  disabled: boolean;
  send: () => void;
  busy: boolean;
  title?: string;
}) {
  const { lang, label, t } = useLanguage();
  const { u, w } = useSize();
  const ka = lang === 'ka' && !title;
  const [drive] = useState(() => new Animated.Value(0));
  const [shimmer] = useState(() => new Animated.Value(0));
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!busy || reduce) {
      drive.setValue(0);
      return;
    }
    const run = Animated.timing(drive, { toValue: 1, duration: 750, useNativeDriver: Platform.OS !== 'web' });
    run.start();
    return () => run.stop();
  }, [busy, drive, reduce]);

  useEffect(() => {
    if (disabled || busy || reduce) {
      shimmer.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(2400),
        Animated.timing(shimmer, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(shimmer, { toValue: 0, duration: 0, useNativeDriver: Platform.OS !== 'web' }),
        Animated.delay(2200),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [disabled, busy, reduce, shimmer]);

  return (
    <Tap
      accessibilityLabel={title || label('book')}
      disabled={disabled}
      disabledOpacity={title ? 0.88 : 0.68}
      onPress={send}
      style={[
        center,
        {
          height: Math.max(54, 64 * u),
          borderRadius: 20,
          backgroundColor: '#054424',
          borderWidth: 1,
          borderColor: 'rgba(182, 240, 148, 0.25)',
          boxShadow: '0px 10px 22px -6px rgba(5, 68, 36, 0.36)',
          overflow: 'hidden',
        },
      ]}
    >
      <Gradient tone="road" radius={20} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg viewBox="0 0 400 78" width="100%" height="100%" preserveAspectRatio="none">
          <Path d="M0 32Q64 8 116 0H0Z" fill="#7be098" opacity={0.22} />
          <Path d="M11 64Q108 39 178 78H0Z" fill="#4ec26d" opacity={0.16} />
          <Path d="M240 78Q333 26 400 55Q348 43 300 78Z" fill="#7be098" opacity={0.18} />
          <Path
            d={
              ka
                ? 'M46 53 C85 57 103 39 136 39 M264 39 C292 39 330 24 360 39'
                : 'M46 53C98 43 149 66 228 59S331 25 360 39'
            }
            fill="none"
            stroke="rgba(255,255,255,0.88)"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeDasharray="6 7"
          />
          <Pin x={25} y={29} />
          <Pin x={359} y={20} />
        </Svg>
      </View>

      {/* Soft diagonal light sweep when ready */}
      {!disabled && !busy && !reduce && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: -20,
            bottom: -20,
            width: 76,
            backgroundColor: 'rgba(255, 255, 255, 0.16)',
            transform: [
              {
                translateX: shimmer.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-w * 0.75, w * 0.75],
                }),
              },
              { skewX: '-22deg' },
            ],
          }}
        />
      )}

      {ka && !busy ? (
        <View style={[StyleSheet.absoluteFill, center]}>
          <Svg viewBox={order.viewBox} width="26%" height="49%" preserveAspectRatio="xMidYMid meet">
            {order.paths.map((d, i) => (
              <Path key={i} d={d} fill="white" stroke="white" strokeWidth={34} />
            ))}
          </Svg>
        </View>
      ) : (
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.1}
          style={{
            fontFamily: lang === 'ka' ? 'BPG' : 'InterBold',
            color: 'white',
            fontSize: Math.max(14, (title ? 16 : lang === 'ru' ? 18 : 20) * u),
            textAlign: 'center',
            position: 'absolute',
            top: '23%',
            left: '13%',
            width: '55%',
          }}
        >
          {busy ? t('იგზავნება…', 'Sending…', 'Отправка…') : title || label('book')}
        </Text>
      )}
      <Animated.Image
        source={artwork.taxi}
        resizeMode="contain"
        style={{
          position: 'absolute',
          width: '17.6%',
          height: '66%',
          left: '69.4%',
          top: '18%',
          transform: [
            { translateX: drive.interpolate({ inputRange: [0, 1], outputRange: [0, 150 * u] }) },
            { rotate: '-14deg' },
          ],
        }}
      />
    </Tap>
  );
}

export function Choice({
  active,
  children,
  accessibilityLabel,
  onPress,
  style,
  tone = 'leaf',
  disabled = false,
  radius = 14,
}: {
  active: boolean;
  children: ReactNode;
  accessibilityLabel: string;
  onPress: () => void;
  style: ViewStyle;
  tone?: 'leaf' | 'hour' | 'pale';
  disabled?: boolean;
  radius?: number;
}) {
  return (
    <Tap
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      {...(Platform.OS === 'web' ? { 'aria-pressed': active } : {})}
      disabled={disabled}
      onPress={onPress}
      style={[
        row,
        center,
        lift,
        {
          borderRadius: radius,
          borderColor: active ? (tone === 'pale' ? green : '#0a5e30') : line,
          borderWidth: active && tone === 'pale' ? 1.5 : 1,
          boxShadow:
            active && tone !== 'pale'
              ? '0px 6px 16px -4px rgba(7, 82, 42, 0.30)'
              : lift.boxShadow,
        },
        style,
      ]}
    >
      {active && <Gradient tone={tone} radius={radius - 1} />}
      {children}
    </Tap>
  );
}
