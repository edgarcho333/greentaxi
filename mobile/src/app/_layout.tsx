import { embeddedAndroid } from '../artwork';
import { Tabs } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { CarTaxiFront, Ticket, PhoneCall, type LucideIcon } from 'lucide-react-native';
import { View, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OrdersProvider } from '../orders';
import { LanguageProvider, useLanguage } from '../language';
import { useSize } from '../Journey';

function tab(title: string, Icon: LucideIcon, flex = 1) {
  return {
    title,
    tabBarAccessibilityLabel: title,
    tabBarItemStyle: { flex },
    tabBarIcon: function IconView({ focused }: { focused: boolean }) {
      const color = focused ? '#0a751b' : '#656964';
      return (
        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
          {focused && (
            <View
              style={{
                height: 3,
                width: 34,
                backgroundColor: '#369e1a',
                borderBottomLeftRadius: 4,
                borderBottomRightRadius: 4,
                position: 'absolute',
                top: -7,
              }}
            />
          )}
          <Icon
            color={color}
            size={21}
            strokeWidth={focused ? 2.2 : 1.9}
            fill={focused ? '#dcf4bc' : 'none'}
            style={{ transform: [{ rotate: Icon === Ticket ? '-10deg' : '0deg' }] }}
          />
        </View>
      );
    },
  };
}

export default function Layout() {
  const [loaded, error] = useFonts(
    embeddedAndroid
      ? {}
      : {
          BPG: require('../../assets/journey/BPGWeb002Caps.ttf'),
          InterBold: require('../../assets/journey/InterBold.ttf'),
          FiraGO: require('../../assets/FiraGO-400.ttf'),
          FiraGOSemi: require('../../assets/FiraGO-600.ttf'),
          FiraGOBold: require('../../assets/FiraGO-700.ttf'),
        },
  );
  if (!loaded && !error) return null;
  return (
    <LanguageProvider>
      <OrdersProvider>
        <Navigation />
      </OrdersProvider>
    </LanguageProvider>
  );
}

function Navigation() {
  const { lang, label } = useLanguage();
  const { u, w } = useSize();
  const insets = useSafeAreaInsets();
  return (
    <>
      <StatusBar style="dark" />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarActiveTintColor: '#0a751b',
          tabBarInactiveTintColor: '#656964',
          tabBarLabelPosition: 'below-icon',
          tabBarStyle: {
            alignSelf: 'center',
            width: w,
            height: 61 + insets.bottom,
            paddingBottom: insets.bottom + 5,
            paddingHorizontal: 6 * u,
            backgroundColor: '#fffcf8',
            borderTopColor: 'white',
            boxShadow: '0px -4px 14px rgba(68,37,2,0.06)',
          },
          tabBarLabel: ({ children, color }) => (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.12}
              style={{
                fontFamily: lang === 'ka' ? 'BPG' : 'InterBold',
                fontSize: lang === 'ka' ? Math.max(10, 11.5 * u) : 12,
                color,
                textAlign: 'center',
                letterSpacing: -0.18,
              }}
            >
              {children}
            </Text>
          ),
          tabBarIconStyle: { height: 25, marginBottom: 1 },
        }}
      >
        <Tabs.Screen name="index" options={tab(label('home'), CarTaxiFront)} />
        <Tabs.Screen name="bookings" options={tab(label('trips'), Ticket, 1.42)} />
        <Tabs.Screen name="help" options={tab(label('contacts'), PhoneCall)} />
        <Tabs.Screen name="alerts" options={{ href: null, title: label('alerts') }} />
        <Tabs.Screen name="booking" options={{ href: null, title: label('booking') }} />
      </Tabs>
    </>
  );
}
