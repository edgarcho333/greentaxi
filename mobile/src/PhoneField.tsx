import { useState, type Ref } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { Check, ChevronDown } from 'lucide-react-native';
import { normalizePhone } from '../../shared/phone';
import { Flag, lift, paper, row, useShake, useSize } from './Journey';
import { hapticSelect } from './haptics';
import { countries, useLanguage } from './language';
import { Tap, green, ink, line } from './ui';

const codes = [
  ['+995', '555 12 34 56', '🇬🇪', /^5\d{8}$/],
  ['+374', '91 12 34 56', '🇦🇲', /^[1-9]\d{7}$/],
  ['+994', '50 123 45 67', '🇦🇿', /^[1-9]\d{8}$/],
  ['+90', '532 123 45 67', '🇹🇷', /^[1-9]\d{9}$/],
  ['+7', '912 345 67 89', '🇷🇺', /^[348967]\d{9}$/],
  ['+7', '701 234 56 78', '🇰🇿', /^[67]\d{9}$/],
  ['+380', '67 123 45 67', '🇺🇦', /^[1-9]\d{8}$/],
  ['+1', '202 555 0123', '🇺🇸', /^[2-9]\d{2}[2-9]\d{6}$/],
  ['+', '', '🌐', /^[1-9]\d{8,14}$/],
] as const;

export type Phone = { country: number; digits: string };

export function parsePhone(value: string, country = 0): Phone {
  let digits = value.replace(/\D/g, '');
  const international =
    /^\s*\+/.test(value) ||
    digits.startsWith('00') ||
    (country === 0 && digits.startsWith('995') && digits.length === 12);
  if (international) {
    const full = '+' + digits.replace(/^00/, '');
    country = codes.findIndex(([code]) => full.startsWith(code));
    if (country === 4 && /^\+7[67]/.test(full)) country = 5;
    digits = full.slice(codes[country][0].length);
  }
  return { country, digits };
}

export function phoneValue({ country, digits }: Phone) {
  const [code, , , valid] = codes[country];
  return valid.test(digits) ? normalizePhone(code + digits) : null;
}

function display({ country, digits }: Phone) {
  let rest = digits;
  const groups = codes[country][1].split(' ').map((s) => {
    const part = rest.slice(0, s.length);
    rest = rest.slice(s.length);
    return part;
  });
  return [...groups, rest].filter(Boolean).join(' ');
}

export function PhoneField({
  value,
  onChange,
  input,
  next,
  shakeKey = 0,
}: {
  value: Phone;
  onChange: (phone: Phone) => void;
  input: Ref<TextInput>;
  next: () => void;
  shakeKey?: number;
}) {
  const { index, label, t } = useLanguage();
  const { u, small } = useSize();
  const insets = useSafeAreaInsets();
  const [show, choose] = useState(false);
  const [focused, focus] = useState(false);
  const shake = useShake(shakeKey);
  const { country } = value;
  const [dial, hint, flag] = codes[country];

  return (
    <Animated.View
      style={[
        lift,
        row,
        {
          height: Math.max(48, 50 * u),
          borderRadius: 15 * u,
          borderWidth: focused ? 1.6 : 1,
          borderColor: focused ? green : line,
          overflow: 'hidden',
        },
        shake,
      ]}
    >
      <Tap
        accessibilityLabel={label('country') + ' ' + dial}
        onPress={() => choose(true)}
        style={[
          row,
          {
            paddingLeft: (small ? 12 : 16) * u,
            paddingRight: 11 * u,
            height: '100%',
            gap: 7 * u,
            backgroundColor: '#f5f9f4',
          },
        ]}
      >
        {country === 0 ? <Flag width={25 * u} code="ka" /> : <Text style={{ fontSize: 18 * u }}>{flag}</Text>}
        <Text
          maxFontSizeMultiplier={1.12}
          style={{ fontFamily: 'InterBold', fontSize: Math.max(14, 16 * u), color: ink }}
        >
          {dial}
        </Text>
        <ChevronDown size={13 * u} strokeWidth={2.6} color="#5a6e61" />
      </Tap>
      <View style={{ height: '100%', width: 1, backgroundColor: line }} />
      <TextInput
        ref={input}
        onFocus={() => focus(true)}
        onBlur={() => focus(false)}
        accessibilityLabel={t('ტელეფონის ნომერი', 'Phone number', 'Номер телефона')}
        autoComplete="tel"
        keyboardType="phone-pad"
        returnKeyType="next"
        onSubmitEditing={next}
        value={display(value)}
        onChangeText={(v) => onChange(parsePhone(v, country))}
        maxLength={26}
        placeholder={hint || label('international')}
        placeholderTextColor="#7b8d80"
        selectionColor={green}
        style={{
          flex: 1,
          height: '100%',
          fontFamily: !hint && !value.digits && index === 0 ? 'FiraGO' : 'InterBold',
          fontSize: !hint && !value.digits ? Math.max(13, 14 * u) : Math.max(15.5, 16.5 * u),
          letterSpacing: -0.15,
          paddingVertical: 0,
          paddingHorizontal: (small ? 12 : 15) * u,
          color: ink,
        }}
      />
      <Modal
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        visible={show}
        animationType="fade"
        onRequestClose={() => choose(false)}
      >
        <Pressable
          accessibilityLabel={label('close')}
          style={{ flex: 1, backgroundColor: '#07241566' }}
          onPress={() => choose(false)}
        />
        <View
          style={{
            backgroundColor: '#ffffff',
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            paddingTop: 20,
            paddingHorizontal: 20,
            paddingBottom: Math.max(20, insets.bottom + 10),
            maxHeight: '78%',
            borderTopWidth: 1,
            borderColor: line,
          }}
        >
          <View style={[row, { justifyContent: 'space-between', marginBottom: 12 }]}>
            <Text style={{ fontFamily: index === 0 ? 'FiraGOBold' : 'InterBold', fontSize: 17, color: ink }}>
              {label('country')}
            </Text>
            <Tap onPress={() => choose(false)} hitSlop={10}>
              <Text style={{ fontFamily: 'FiraGOSemi', color: green }}>{label('close')}</Text>
            </Tap>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
            {codes.map(([code, , emoji], i) => (
              <Tap
                key={i}
                accessibilityState={{ selected: country === i }}
                style={[
                  row,
                  {
                    gap: 10,
                    minHeight: 46,
                    paddingHorizontal: 10,
                    borderRadius: 12,
                    backgroundColor: country === i ? paper : 'transparent',
                  },
                ]}
                onPress={() => {
                  hapticSelect();
                  if (i !== country) onChange({ country: i, digits: '' });
                  choose(false);
                }}
              >
                <Text style={{ fontFamily: 'FiraGO', fontSize: 16, flex: 1, color: ink }}>
                  {emoji} {countries[index][i]} {code}
                </Text>
                {country === i && <Check color={green} size={19} />}
              </Tap>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </Animated.View>
  );
}
