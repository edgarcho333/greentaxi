import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconProps = {
  size?: number;
  color?: string;
};

/** Sleek filled car silhouette (SF Symbols / modern mobility style) */
export function CarIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.4 6.2A3 3 0 0 1 8.2 4.5h7.6a3 3 0 0 1 2.8 1.7l1.2 3.1A3.2 3.2 0 0 1 21.5 12v4.6a1.9 1.9 0 0 1-1.9 1.9h-.8a1.6 1.6 0 0 1-1.6-1.6v-.4H6.8v.4a1.6 1.6 0 0 1-1.6 1.6h-.8a1.9 1.9 0 0 1-1.9-1.9V12a3.2 3.2 0 0 1 1.7-2.7l1.2-3.1Zm2.8.3c-.5 0-.9.3-1.1.7L6 9.8h12l-1.1-2.6a1.2 1.2 0 0 0-1.1-.7H8.2ZM7.25 14a1.35 1.35 0 1 0 0-2.7 1.35 1.35 0 0 0 0 2.7Zm9.5 0a1.35 1.35 0 1 0 0-2.7 1.35 1.35 0 0 0 0 2.7Z"
      />
    </Svg>
  );
}

/** Crisp filled boarding-pass ticket with side notches & stub perforation */
export function TicketIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4.5 5.5A2.5 2.5 0 0 0 2 8v1.9a.7.7 0 0 0 .6.7 1.5 1.5 0 0 1 0 2.8.7.7 0 0 0-.6.7V16a2.5 2.5 0 0 0 2.5 2.5h15A2.5 2.5 0 0 0 22 16v-1.9a.7.7 0 0 0-.6-.7 1.5 1.5 0 0 1 0-2.8.7.7 0 0 0 .6-.7V8a2.5 2.5 0 0 0-2.5-2.5h-15ZM9 8.2a.8.8 0 0 1 .8.8v1a.8.8 0 1 1-1.6 0V9a.8.8 0 0 1 .8-.8Zm0 5a.8.8 0 0 1 .8.8v1a.8.8 0 1 1-1.6 0v-1a.8.8 0 0 1 .8-.8Zm3.7-2.7a.8.8 0 0 1 .8-.8h4a.8.8 0 1 1 0 1.6h-4a.8.8 0 0 1-.8-.8Zm0 3a.8.8 0 0 1 .8-.8h2.6a.8.8 0 1 1 0 1.6h-2.6a.8.8 0 0 1-.8-.8Z"
      />
    </Svg>
  );
}

/** Classic sleek solid iOS-style phone handset */
export function PhoneIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.24.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2Z"
      />
    </Svg>
  );
}

/** Bold Apple-Maps-style solid location pin */
export function PinIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.25A7.25 7.25 0 0 0 4.75 9.5c0 4.65 5.36 10.35 6.66 11.67a.84.84 0 0 0 1.18 0c1.3-1.32 6.66-7.02 6.66-11.67A7.25 7.25 0 0 0 12 2.25Zm0 9.85a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2Z"
      />
    </Svg>
  );
}

/** Solid GPS pickup origin target */
export function OriginIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z"
      />
      <Circle cx="12" cy="12" r="3.2" fill={color} />
    </Svg>
  );
}

/** Solid notification bell */
export function BellIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        d="M12 2.5a1.5 1.5 0 0 0-1.5 1.5v.35A6.5 6.5 0 0 0 5.5 10.7v3.62l-1.35 1.8A1 1 0 0 0 4.95 17.7h14.1a1 1 0 0 0 .8-1.58l-1.35-1.8V10.7a6.5 6.5 0 0 0-5-6.35V4A1.5 1.5 0 0 0 12 2.5ZM9.6 19a2.5 2.5 0 0 0 4.8 0H9.6Z"
      />
    </Svg>
  );
}

/** Solid shield with check cutout */
export function ShieldIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.4a1.2 1.2 0 0 1 .48.1l7 3.05a1.2 1.2 0 0 1 .72 1.1v5.1c0 4.8-3.05 8.27-7.75 9.75a1.5 1.5 0 0 1-.9 0C6.85 20.02 3.8 16.55 3.8 11.75v-5.1a1.2 1.2 0 0 1 .72-1.1l7-3.05a1.2 1.2 0 0 1 .48-.1Zm3.82 6.88a.9.9 0 0 0-1.27 0l-3.45 3.45-1.45-1.45a.9.9 0 1 0-1.27 1.27l2.08 2.08a.9.9 0 0 0 1.27 0l4.09-4.08a.9.9 0 0 0 0-1.27Z"
      />
    </Svg>
  );
}

/** Solid passenger group silhouette */
export function PassengersIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="9.2" cy="8.2" r="3.4" fill={color} />
      <Path fill={color} d="M3.2 18.6c0-2.9 2.7-5 6-5s6 2.1 6 5a1.2 1.2 0 0 1-1.2 1.2H4.4a1.2 1.2 0 0 1-1.2-1.2Z" />
      <Circle cx="16.4" cy="9.4" r="2.5" fill={color} opacity={0.85} />
      <Path fill={color} opacity={0.85} d="M16.1 13.7c2.6.2 4.7 1.9 4.7 4.4a1.1 1.1 0 0 1-1.1 1.1h-3.1a6.4 6.4 0 0 0-.5-5.5Z" />
    </Svg>
  );
}

/** Solid isometric parcel box */
export function ParcelIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path fill={color} d="M12 2.5 3.8 6.8l8.2 4.3 3.3-1.73-7.6-4.02 1.6-.84 7.6 4.02L20.2 6.8 12 2.5Z" />
      <Path fill={color} d="M3.2 8.2v7.9c0 .6.33 1.14.85 1.42l7.2 3.83v-8.85L3.2 8.2Z" />
      <Path fill={color} opacity={0.84} d="M20.8 8.2l-8.05 4.3v8.85l7.2-3.83a1.6 1.6 0 0 0 .85-1.42V8.2Z" />
    </Svg>
  );
}

/** Solid clock with crisp negative-space hands */
export function ClockIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm.9 4.75a.9.9 0 0 0-1.8 0v4.9c0 .3.15.58.4.75l3.2 2.15a.9.9 0 1 0 1-1.5l-2.8-1.88V7.25Z"
      />
    </Svg>
  );
}

/** Solid check circle */
export function CheckCircleIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm4.42 7.22a.95.95 0 0 0-1.34-1.34l-4.18 4.18-1.88-1.88a.95.95 0 1 0-1.34 1.34l2.55 2.55a.95.95 0 0 0 1.34 0l4.85-4.85Z"
      />
    </Svg>
  );
}

/** Solid X circle */
export function XCircleIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm-2.18 5.98a.95.95 0 0 0-1.34 1.34L10.66 12l-2.18 2.18a.95.95 0 1 0 1.34 1.34L12 13.34l2.18 2.18a.95.95 0 1 0 1.34-1.34L13.34 12l2.18-2.18a.95.95 0 1 0-1.34-1.34L12 10.66 9.82 8.48Z"
      />
    </Svg>
  );
}

/** Solid legal document */
export function DocIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.5 2.75A2.25 2.25 0 0 0 4.25 5v14A2.25 2.25 0 0 0 6.5 21.25h11A2.25 2.25 0 0 0 19.75 19V8.6a2.25 2.25 0 0 0-.66-1.59l-3.6-3.6a2.25 2.25 0 0 0-1.59-.66H6.5Zm2.25 7.5a.85.85 0 0 1 .85-.85h4.8a.85.85 0 1 1 0 1.7H9.6a.85.85 0 0 1-.85-.85Zm0 3.5a.85.85 0 0 1 .85-.85h4.8a.85.85 0 1 1 0 1.7H9.6a.85.85 0 0 1-.85-.85Zm0 3.5a.85.85 0 0 1 .85-.85h2.9a.85.85 0 1 1 0 1.7H9.6a.85.85 0 0 1-.85-.85Z"
      />
    </Svg>
  );
}

/** Solid help / support bubble */
export function SupportIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm-2.1 6.75a2.1 2.1 0 1 1 3.63 1.44c-.53.54-1.08.92-1.35 1.38-.18.3-.23.6-.23.98a.9.9 0 1 1-1.8 0c0-.72.14-1.33.48-1.9.42-.72 1.12-1.18 1.55-1.62a.35.35 0 0 0-.25-.6.4.4 0 0 0-.38.32.9.9 0 1 1-1.65 0ZM12 17.35a1.15 1.15 0 1 0 0-2.3 1.15 1.15 0 0 0 0 2.3Z"
      />
    </Svg>
  );
}

/** Bold chain link */
export function LinkIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        d="M10 13a4.2 4.2 0 0 0 6 .1l2.2-2.2a4.2 4.2 0 1 0-5.94-5.94l-1.1 1.1"
      />
      <Path
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        d="M14 11a4.2 4.2 0 0 0-6-.1l-2.2 2.2a4.2 4.2 0 1 0 5.94 5.94l1.1-1.1"
      />
    </Svg>
  );
}

/** Solid copy overlapping documents */
export function CopyIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="8.5" y="7.5" width="11" height="13" rx="2.4" fill={color} />
      <Path
        fill={color}
        opacity={0.45}
        d="M6.8 3.5h7.9c1.2 0 2.1.88 2.28 2H9.2A2.7 2.7 0 0 0 6.5 8.2v8.28c-1.12-.18-2-1.08-2-2.28V5.8A2.3 2.3 0 0 1 6.8 3.5Z"
      />
    </Svg>
  );
}

/** Bold rounded counter-clockwise history / reuse arrow */
export function ReuseIcon({ size = 20, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4.5 11.5A7.5 7.5 0 1 1 6.8 17M4.5 6.5v5h5"
      />
    </Svg>
  );
}

/** Bold clean right directional arrow */
export function ArrowIcon({ size = 18, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4.5 12h15m0 0-5.2-5.2M19.5 12l-5.2 5.2"
      />
    </Svg>
  );
}

/** Bold clean left back arrow */
export function BackArrowIcon({ size = 18, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.5 12h-15m0 0 5.2-5.2M4.5 12l5.2 5.2"
      />
    </Svg>
  );
}

/** Clean chevron right */
export function ChevronRightIcon({ size = 18, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m9.5 6 6 6-6 6"
      />
    </Svg>
  );
}

/** Clean chevron down */
export function ChevronDownIcon({ size = 18, color = '#12231a' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m6 9.5 6 6 6-6"
      />
    </Svg>
  );
}
