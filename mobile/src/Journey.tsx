import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { G, Path, Rect } from 'react-native-svg';
import { ArrowRight, Check, Leaf } from 'lucide-react-native';
import { languages, useLanguage, type Language } from './language';
import { Tap, green, pine, ink, selected, line, cardBorder } from './ui';

export const paper = '#f5f8f3';
export const center: ViewStyle = { alignItems: 'center', justifyContent: 'center' };
export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export const lift: ViewStyle = {
  backgroundColor: '#ffffff',
  borderColor: '#cbd9ce',
  borderWidth: 1,
  borderRadius: 11,
};

export function useSize() {
  const { width, height } = useWindowDimensions();
  const { left, right, top } = useSafeAreaInsets();
  const w = Math.min(width - left - right, 460);
  const small = w <= 365;
  const short = height < 740;
  return { w, small, short, top, u: w / 426 };
}

export function Flag({ code, width }: { code: Language; width: number }) {
  return (
    <View
      style={{
        width,
        height: (width * 2) / 3,
        borderRadius: Math.max(2, width * 0.14),
        overflow: 'hidden',
        backgroundColor: 'white',
        borderWidth: 0.5,
        borderColor: '#d6e2d6',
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

/** Crisp top brand bar matching .public-header on https://green-taxi.ge */
export function Cover() {
  const { u, small, top } = useSize();
  const { lang, change } = useLanguage();
  return (
    <View
      style={{
        paddingTop: top + 10,
        paddingBottom: 12,
        paddingHorizontal: 18,
        backgroundColor: '#ffffff',
        borderBottomWidth: 1,
        borderBottomColor: line,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
      }}
    >
      <View style={[row, { gap: 8 }]} accessibilityRole="header" accessibilityLabel="Green Taxi">
        <View
          style={[
            center,
            {
              width: 34,
              height: 34,
              borderRadius: 10,
              backgroundColor: selected,
              borderWidth: 1,
              borderColor: '#cde2cf',
            },
          ]}
        >
          <Leaf size={19} color={green} strokeWidth={2.3} />
        </View>
        <Text
          style={{
            fontFamily: 'InterBold',
            fontSize: small ? 20 : 22,
            letterSpacing: -0.6,
            color: green,
          }}
        >
          Green<Text style={{ color: ink }}>Taxi</Text>
        </Text>
      </View>

      <View
        style={[
          row,
          {
            backgroundColor: '#f5f8f3',
            borderRadius: 10,
            borderWidth: 1,
            borderColor: line,
            padding: 3,
            gap: 2,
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
              hitSlop={{ top: 4, bottom: 4 }}
              style={[
                center,
                {
                  width: small ? 34 : 38,
                  height: 30,
                  borderRadius: 7,
                  backgroundColor: active ? '#ffffff' : 'transparent',
                  borderWidth: active ? 1 : 0,
                  borderColor: active ? cardBorder : 'transparent',
                },
              ]}
            >
              <Flag code={code} width={Math.max(20, 22 * u)} />
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

export function Tick({ u, white = false, size = 18 }: { u: number; white?: boolean; size?: number }) {
  return (
    <View
      style={[
        center,
        {
          width: Math.max(17, size * u),
          height: Math.max(17, size * u),
          borderRadius: 20,
          backgroundColor: white ? 'rgba(255,255,255,0.22)' : green,
        },
      ]}
    >
      <Check color="white" size={Math.max(11, size * 0.65 * u)} strokeWidth={2.8} />
    </View>
  );
}

/** Primary submit CTA matching .booking-submit on https://green-taxi.ge */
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
  return (
    <Tap
      accessibilityLabel={title || label('book')}
      disabled={disabled}
      disabledOpacity={title ? 0.85 : 0.55}
      onPress={send}
      style={[
        row,
        center,
        {
          minHeight: 54,
          borderRadius: 11,
          backgroundColor: green,
          borderWidth: 1,
          borderColor: green,
          paddingHorizontal: 20,
          gap: 10,
          boxShadow: '0px 6px 16px rgba(0, 83, 62, 0.18)',
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator color="white" size="small" />
      ) : null}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.15}
        style={{
          fontFamily: lang === 'ka' ? 'FiraGOBold' : 'InterBold',
          color: 'white',
          fontSize: 16,
          letterSpacing: -0.1,
        }}
      >
        {busy ? t('იგზავნება…', 'Sending…', 'Отправка…') : title || label('book')}
      </Text>
      {!busy && !title && <ArrowRight color="white" size={19} strokeWidth={2.2} />}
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
}: {
  active: boolean;
  children: ReactNode;
  accessibilityLabel: string;
  onPress: () => void;
  style: ViewStyle;
  tone?: 'leaf' | 'hour' | 'pale';
  disabled?: boolean;
}) {
  const activeStyle: ViewStyle = !active
    ? { backgroundColor: '#ffffff', borderColor: '#cbd9ce' }
    : tone === 'pale'
      ? { backgroundColor: selected, borderColor: green, borderWidth: 1.5 }
      : { backgroundColor: green, borderColor: green };

  return (
    <Tap
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      {...(Platform.OS === 'web' ? { 'aria-pressed': active } : {})}
      disabled={disabled}
      onPress={onPress}
      style={[row, center, lift, activeStyle, style]}
    >
      {children}
    </Tap>
  );
}

export { pine };
