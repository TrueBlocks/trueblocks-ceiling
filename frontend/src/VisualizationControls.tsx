import { Select, Checkbox, Group } from '@mantine/core';
import type {
  AnalysisMode,
  ReferenceMode,
  InterpolationMode,
  DirectionFilter,
  AnalysisSettings,
} from './flatnessUtils';

interface VisualizationControlsProps {
  settings: AnalysisSettings;
  onChange: (settings: AnalysisSettings) => void;
}

const ANALYSIS_OPTIONS: { value: AnalysisMode; label: string }[] = [
  { value: 'raw', label: 'Raw measurements' },
  { value: 'relative', label: 'Relative to reference' },
  { value: 'neighbor', label: 'Neighbor difference' },
  { value: 'gradient', label: 'Gradient (rate of change)' },
  { value: 'shimplane', label: 'Shim or plane' },
];

const REFERENCE_OPTIONS: { value: ReferenceMode; label: string }[] = [
  { value: 'median', label: 'Median' },
  { value: 'highest', label: 'Highest point' },
  { value: 'lowest', label: 'Lowest point' },
  { value: 'bestfit', label: 'Best-fit plane' },
];

const INTERPOLATION_OPTIONS: { value: InterpolationMode; label: string }[] = [
  { value: 'none', label: 'Grid (discrete)' },
  { value: 'bilinear', label: 'Bilinear' },
  { value: 'bicubic', label: 'Bicubic' },
  { value: 'idw', label: 'IDW (inverse distance)' },
];

const TOLERANCE_OPTIONS = [
  { value: '0.0625', label: '1/16"' },
  { value: '0.125', label: '1/8"' },
  { value: '0.25', label: '1/4"' },
  { value: '0.375', label: '3/8"' },
  { value: '0.5', label: '1/2"' },
];

const DIRECTION_OPTIONS: { value: DirectionFilter; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'ns', label: 'N-S only' },
  { value: 'ew', label: 'E-W only' },
];

function VisualizationControls({ settings, onChange }: VisualizationControlsProps) {
  return (
    <div className="viz-controls">
      <Group gap="xs" wrap="wrap">
        <Select
          size="xs"
          label="Analysis"
          data={ANALYSIS_OPTIONS}
          value={settings.analysis}
          onChange={(val) => val && onChange({ ...settings, analysis: val as AnalysisMode })}
          styles={{ root: { width: 170 }, label: { color: '#aaa', fontSize: '0.7rem' } }}
          allowDeselect={false}
        />
        <Select
          size="xs"
          label="Reference"
          data={REFERENCE_OPTIONS}
          value={settings.reference}
          onChange={(val) => val && onChange({ ...settings, reference: val as ReferenceMode })}
          disabled={settings.analysis !== 'relative' && settings.analysis !== 'shimplane'}
          styles={{ root: { width: 140 }, label: { color: '#aaa', fontSize: '0.7rem' } }}
          allowDeselect={false}
        />
        <Select
          size="xs"
          label="Interpolation"
          data={INTERPOLATION_OPTIONS}
          value={settings.interpolation}
          onChange={(val) =>
            val && onChange({ ...settings, interpolation: val as InterpolationMode })
          }
          styles={{ root: { width: 155 }, label: { color: '#aaa', fontSize: '0.7rem' } }}
          allowDeselect={false}
        />
        <Select
          size="xs"
          label="Tolerance"
          data={TOLERANCE_OPTIONS}
          value={String(settings.toleranceInches)}
          onChange={(val) => val && onChange({ ...settings, toleranceInches: parseFloat(val) })}
          styles={{ root: { width: 95 }, label: { color: '#aaa', fontSize: '0.7rem' } }}
          allowDeselect={false}
        />
        <Select
          size="xs"
          label="Direction"
          data={DIRECTION_OPTIONS}
          value={settings.directionFilter}
          onChange={(val) =>
            val && onChange({ ...settings, directionFilter: val as DirectionFilter })
          }
          styles={{ root: { width: 100 }, label: { color: '#aaa', fontSize: '0.7rem' } }}
          allowDeselect={false}
        />
        <Checkbox
          size="xs"
          label="Contours"
          checked={settings.showContours}
          onChange={(e) => onChange({ ...settings, showContours: e.currentTarget.checked })}
          styles={{
            root: { alignSelf: 'flex-end', paddingBottom: 4 },
            label: { color: '#aaa', fontSize: '0.7rem' },
          }}
        />
        <Checkbox
          size="xs"
          label="Hide labels"
          checked={settings.hideLabels}
          onChange={(e) => onChange({ ...settings, hideLabels: e.currentTarget.checked })}
          styles={{
            root: { alignSelf: 'flex-end', paddingBottom: 4 },
            label: { color: '#aaa', fontSize: '0.7rem' },
          }}
        />
        <Checkbox
          size="xs"
          label="Waypoints"
          checked={settings.showWaypoints}
          onChange={(e) => onChange({ ...settings, showWaypoints: e.currentTarget.checked })}
          styles={{
            root: { alignSelf: 'flex-end', paddingBottom: 4 },
            label: { color: '#aaa', fontSize: '0.7rem' },
          }}
        />
      </Group>
    </div>
  );
}

export default VisualizationControls;
