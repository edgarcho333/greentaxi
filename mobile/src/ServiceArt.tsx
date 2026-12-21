import { Text, View } from 'react-native';
import { Briefcase, CarFront, Check, Dog, Package } from 'lucide-react-native';
import { type Service } from './api';
import { useLanguage } from './language';
import { row } from './Journey';
import { Tap, green } from './ui';

const services = [
  { name: 'bag', Icon: Briefcase },
  { name: 'pet', Icon: Dog },
  { name: 'parcel', Icon: Package },
  { name: 'car', Icon: CarFront },
] as const;

export function Services({
  luggage,
  dog,
  kind,
  bag,
  pet,
  type,
}: {
  luggage: boolean;
  dog: boolean;
  kind: Service;
  bag: (v: boolean) => void;
  pet: (v: boolean) => void;
  type: (v: Service) => void;
}) {
  const { lang, label } = useLanguage();
  const active = { bag: luggage, pet: dog, parcel: kind === 'parcel', car: kind === 'whole_car' };
  return (
    <View style={[row, { flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 }]}>
      {services.map(({ name, Icon }) => {
        const on = active[name];
        const car = name === 'car';
        function toggle() {
          if (name === 'bag') bag(!luggage);
          else if (name === 'pet') pet(!dog);
          else type(on ? 'passenger' : car ? 'whole_car' : 'parcel');
        }
        return (
          <Tap
            key={name}
            accessibilityLabel={label(name)}
            accessibilityState={{ selected: on }}
            onPress={toggle}
            style={[
              row,
              {
                width: '48.8%',
                minHeight: 54,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: on ? 1.5 : 1,
                backgroundColor: on ? '#e8f3e5' : '#fafcf8',
                borderColor: on ? '#00533e' : '#d1ddd1',
                gap: 8,
              },
            ]}
          >
            <Icon size={18} color={on ? green : '#4a6551'} strokeWidth={2} />
            <Text
              numberOfLines={2}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.12}
              style={{
                flex: 1,
                fontFamily: lang === 'ka' ? 'FiraGOSemi' : 'InterBold',
                fontSize: 13.5,
                lineHeight: 18,
                color: on ? '#075c36' : '#425f49',
              }}
            >
              {label(name)}
            </Text>
            {on && <Check size={16} color={green} strokeWidth={2.5} />}
          </Tap>
        );
      })}
    </View>
  );
}
