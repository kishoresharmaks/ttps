import { ComponentProps } from 'react';
import Svg, { Circle, Line, Path, Polyline } from 'react-native-svg';
import { colors } from '../../theme';

export const APP_ICON_NAMES = [
  'home',
  'compass',
  'ticket',
  'users',
  'user',
  'search',
  'sliders',
  'sparkles',
  'shield-check',
  'leaf',
  'utensils',
  'map-pin',
  'arrow-right',
  'award',
  'bell',
  'check-circle',
  'chevron-right',
  'chevron-down',
  'heart',
  'x',
  'calendar',
  'layers',
  'menu',
  'star',
  'target',
  'grid',
] as const;

export type AppIconName = (typeof APP_ICON_NAMES)[number];

export interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  accessibilityLabel?: string;
  testID?: string;
}

type SvgCommonProps = Pick<
  ComponentProps<typeof Path>,
  'stroke' | 'strokeWidth' | 'strokeLinecap' | 'strokeLinejoin' | 'fill'
>;

export function AppIcon({
  name,
  size = 20,
  color = colors.textPrimary,
  strokeWidth = 1.9,
  accessibilityLabel,
  testID,
}: AppIconProps) {
  const strokeProps: SvgCommonProps = {
    fill: 'none',
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityElementsHidden={!accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
      testID={testID}
    >
      {renderIconPaths(name, strokeProps)}
    </Svg>
  );
}

function renderIconPaths(name: AppIconName, strokeProps: SvgCommonProps) {
  switch (name) {
    case 'home':
      return (
        <>
          <Path d="M3 10.5L12 3l9 7.5" {...strokeProps} />
          <Path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" {...strokeProps} />
        </>
      );
    case 'compass':
      return (
        <>
          <Circle cx={12} cy={12} r={9} {...strokeProps} />
          <Path d="M15.5 8.5l-2 5-5 2 2-5 5-2z" {...strokeProps} />
        </>
      );
    case 'ticket':
      return (
        <>
          <Path
            d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V8z"
            {...strokeProps}
          />
          <Line x1={13} y1={6} x2={13} y2={9} {...strokeProps} />
          <Line x1={13} y1={15} x2={13} y2={18} {...strokeProps} />
          <Line x1={13} y1={11.5} x2={13} y2={12.5} {...strokeProps} />
        </>
      );
    case 'users':
      return (
        <>
          <Circle cx={9} cy={8} r={3.5} {...strokeProps} />
          <Path d="M3 19.5a6 6 0 0 1 12 0" {...strokeProps} />
          <Path d="M16 5.5a3 3 0 0 1 0 5.5" {...strokeProps} />
          <Path d="M17.5 14a5.5 5.5 0 0 1 4 5.5" {...strokeProps} />
        </>
      );
    case 'user':
      return (
        <>
          <Circle cx={12} cy={8} r={4} {...strokeProps} />
          <Path d="M4.5 20a7.5 7.5 0 0 1 15 0" {...strokeProps} />
        </>
      );
    case 'search':
      return (
        <>
          <Circle cx={11} cy={11} r={7} {...strokeProps} />
          <Line x1={16.5} y1={16.5} x2={21} y2={21} {...strokeProps} />
        </>
      );
    case 'sliders':
      return (
        <>
          <Line x1={4} y1={6} x2={20} y2={6} {...strokeProps} />
          <Line x1={4} y1={12} x2={20} y2={12} {...strokeProps} />
          <Line x1={4} y1={18} x2={20} y2={18} {...strokeProps} />
          <Circle cx={9} cy={6} r={2} fill={colors.surface} stroke={strokeProps.stroke} strokeWidth={strokeProps.strokeWidth} />
          <Circle cx={15} cy={12} r={2} fill={colors.surface} stroke={strokeProps.stroke} strokeWidth={strokeProps.strokeWidth} />
          <Circle cx={10} cy={18} r={2} fill={colors.surface} stroke={strokeProps.stroke} strokeWidth={strokeProps.strokeWidth} />
        </>
      );
    case 'sparkles':
      return (
        <>
          <Path
            d="M12 3l1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7L12 3z"
            {...strokeProps}
          />
          <Path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z" {...strokeProps} />
          <Path d="M5 16l.6 1.4L7 18l-1.4.6L5 20l-.6-1.4L3 18l1.4-.6L5 16z" {...strokeProps} />
        </>
      );
    case 'shield-check':
      return (
        <>
          <Path
            d="M12 3l7 3v5.5c0 4.5-3 8.3-7 9.5-4-1.2-7-5-7-9.5V6l7-3z"
            {...strokeProps}
          />
          <Polyline points="9 12 11 14 15.5 9.5" {...strokeProps} />
        </>
      );
    case 'leaf':
      return (
        <>
          <Path d="M19 4C11 4 5 8.5 5 16c0 1.5.5 2.5 1.5 3.5C14 19.5 19 13.5 19 4z" {...strokeProps} />
          <Path d="M5 20c3.5-3.5 7-6.5 11-9" {...strokeProps} />
        </>
      );
    case 'utensils':
      return (
        <>
          <Path d="M6 3v7a2.5 2.5 0 0 0 5 0V3" {...strokeProps} />
          <Line x1={8.5} y1={3} x2={8.5} y2={21} {...strokeProps} />
          <Path d="M17 3v18" {...strokeProps} />
          <Path d="M17 3c2.2 0 3 2.5 3 5.5S19.2 13 17 13" {...strokeProps} />
        </>
      );
    case 'map-pin':
      return (
        <>
          <Path d="M12 21s-6-5.2-6-10.5a6 6 0 1 1 12 0C18 15.8 12 21 12 21z" {...strokeProps} />
          <Circle cx={12} cy={10.5} r={2.2} {...strokeProps} />
        </>
      );
    case 'arrow-right':
      return (
        <>
          <Line x1={5} y1={12} x2={19} y2={12} {...strokeProps} />
          <Polyline points="13 6 19 12 13 18" {...strokeProps} />
        </>
      );
    case 'award':
      return (
        <>
          <Circle cx={12} cy={9} r={5.5} {...strokeProps} />
          <Path d="M9 13.8L8 21l4-2 4 2-1-7.2" {...strokeProps} />
        </>
      );
    case 'bell':
      return (
        <>
          <Path d="M6 16h12l-1.5-2.5V10a4.5 4.5 0 0 0-9 0v3.5L6 16z" {...strokeProps} />
          <Path d="M10 18.5a2 2 0 0 0 4 0" {...strokeProps} />
        </>
      );
    case 'check-circle':
      return (
        <>
          <Circle cx={12} cy={12} r={9} {...strokeProps} />
          <Polyline points="8.5 12.2 11 14.7 15.8 9.8" {...strokeProps} />
        </>
      );
    case 'chevron-right':
      return <Polyline points="9 6 15 12 9 18" {...strokeProps} />;
    case 'chevron-down':
      return <Polyline points="6 9 12 15 18 9" {...strokeProps} />;
    case 'heart':
      return (
        <Path
          d="M12 20.5s-7.5-4.7-7.5-10.2A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 7.5 2.8c0 5.5-7.5 10.2-7.5 10.2z"
          {...strokeProps}
        />
      );
    case 'x':
      return (
        <>
          <Line x1={6} y1={6} x2={18} y2={18} {...strokeProps} />
          <Line x1={18} y1={6} x2={6} y2={18} {...strokeProps} />
        </>
      );
    case 'calendar':
      return (
        <>
          <Path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6z" {...strokeProps} />
          <Line x1={4} y1={10} x2={20} y2={10} {...strokeProps} />
          <Line x1={8} y1={2} x2={8} y2={6} {...strokeProps} />
          <Line x1={16} y1={2} x2={16} y2={6} {...strokeProps} />
        </>
      );
    case 'layers':
      return (
        <>
          <Polyline points="12 3 3 8 12 13 21 8 12 3" {...strokeProps} />
          <Polyline points="3 12 12 17 21 12" {...strokeProps} />
          <Polyline points="3 16 12 21 21 16" {...strokeProps} />
        </>
      );
    case 'menu':
      return (
        <>
          <Line x1={4} y1={7} x2={20} y2={7} {...strokeProps} />
          <Line x1={4} y1={12} x2={20} y2={12} {...strokeProps} />
          <Line x1={4} y1={17} x2={20} y2={17} {...strokeProps} />
        </>
      );
    case 'star':
      return (
        <Path
          d="M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 16.9 6.6 19.8l1-6.1-4.4-4.3 6.1-.9L12 3z"
          {...strokeProps}
        />
      );
    case 'target':
      return (
        <>
          <Circle cx={12} cy={12} r={7} {...strokeProps} />
          <Circle cx={12} cy={12} r={2.5} {...strokeProps} />
          <Line x1={12} y1={2} x2={12} y2={5} {...strokeProps} />
          <Line x1={12} y1={19} x2={12} y2={22} {...strokeProps} />
          <Line x1={2} y1={12} x2={5} y2={12} {...strokeProps} />
          <Line x1={19} y1={12} x2={22} y2={12} {...strokeProps} />
        </>
      );
    case 'grid':
      return (
        <>
          <Path d="M4 4h6v6H4z" {...strokeProps} />
          <Path d="M14 4h6v6h-6z" {...strokeProps} />
          <Path d="M4 14h6v6H4z" {...strokeProps} />
          <Path d="M14 14h6v6h-6z" {...strokeProps} />
        </>
      );
  }
}
