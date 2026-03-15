import { Table, Badge, Select, Text, Anchor } from '@mantine/core';

export interface LightFixture {
  id: string;
  label: string;
  wall: string;
  position: string;
  status: string;
  colorTemp: string;
  x: number;
  y: number;
}

interface LightingTabProps {
  lights: LightFixture[];
  onLightChange: (lights: LightFixture[]) => void;
}

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: 'not-started', label: 'Not Started' },
  { value: 'wired', label: 'Wired' },
  { value: 'installed', label: 'Installed' },
  { value: 'tested', label: 'Tested' },
];

const COLOR_TEMP_OPTIONS = [
  { value: '2700K', label: '2700K (Warm)' },
  { value: '3000K', label: '3000K (Warm White)' },
  { value: '3500K', label: '3500K (Neutral)' },
  { value: '4000K', label: '4000K (Cool White)' },
  { value: '5000K', label: '5000K (Daylight)' },
];

export const DEFAULT_LIGHTS: LightFixture[] = [
  {
    id: '1',
    label: 'Light 1 — NW',
    wall: 'West',
    position: 'NW',
    status: 'not-started',
    colorTemp: '3000K',
    x: 25.25,
    y: 122.85,
  },
  {
    id: '2',
    label: 'Light 2 — NE',
    wall: 'East',
    position: 'NE',
    status: 'not-started',
    colorTemp: '3000K',
    x: 93.75,
    y: 122.85,
  },
  {
    id: '3',
    label: 'Light 3 — SE',
    wall: 'East',
    position: 'SE',
    status: 'not-started',
    colorTemp: '3000K',
    x: 93.75,
    y: 30,
  },
  {
    id: '4',
    label: 'Light 4 — Hallway',
    wall: 'East',
    position: 'Hall',
    status: 'not-started',
    colorTemp: '3000K',
    x: 93.75,
    y: -16.25,
  },
  {
    id: '5',
    label: 'Light 5 — SW',
    wall: 'West',
    position: 'SW',
    status: 'not-started',
    colorTemp: '3000K',
    x: 25.25,
    y: 30,
  },
];

function LightingTab({ lights, onLightChange }: LightingTabProps) {
  const updateLight = (id: string, field: keyof LightFixture, value: string) => {
    onLightChange(lights.map((l) => (l.id === id ? { ...l, [field]: value } : l)));
  };

  const eastLights = lights.filter((l) => l.wall === 'East');
  const westLights = lights.filter((l) => l.wall === 'West');
  const completed = lights.filter((l) => l.status === 'tested').length;

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <Text size="sm" c="dimmed" mb={4}>
          5 × Juno WF4 SWW5 — 4&quot; Ultra-Thin Canless LED Wafer
        </Text>
        <Text size="xs" c="dimmed">
          Daisy-chained series: Switch → NW → NE → SE → Hallway → SW
        </Text>
        <Text size="xs" c="dimmed">
          {completed}/{lights.length} tested &amp; complete
        </Text>
      </div>

      <div style={{ marginBottom: 16 }}>
        <Text size="sm" fw={600} mb={4}>
          West Side (2 lights)
        </Text>
        <LightTable lights={westLights} onUpdate={updateLight} />
      </div>

      <div style={{ marginBottom: 16 }}>
        <Text size="sm" fw={600} mb={4}>
          East Side (3 lights)
        </Text>
        <LightTable lights={eastLights} onUpdate={updateLight} />
      </div>

      <div
        style={{
          marginTop: 24,
          padding: 12,
          background: 'var(--mantine-color-dark-6)',
          borderRadius: 6,
        }}
      >
        <Text size="sm" fw={600} mb={8}>
          Reference
        </Text>
        <Text size="xs" c="dimmed">
          Product: Juno Contractor Select WF4 SWW5 (Home Depot SKU: 1005828230)
        </Text>
        <Text size="xs" c="dimmed">
          Depth: 1.1&quot; — fits under joists, no can needed
        </Text>
        <Text size="xs" c="dimmed">
          Hole size: 4-1/4&quot; — use included template
        </Text>
        <Text size="xs" c="dimmed">
          Installation: Remodel style — cut hole, wire driver box, snap in with spring clips
        </Text>
        <Text size="xs" c="dimmed">
          Video:{' '}
          <Anchor
            href="https://www.youtube.com/results?search_query=How+to+Install+LED+Ultra-Thin+Wafer+Downlight+Lithonia"
            target="_blank"
            size="xs"
          >
            How to Install an LED Ultra-Thin Wafer Downlight
          </Anchor>
        </Text>
      </div>

      <div
        style={{
          marginTop: 16,
          padding: 12,
          background: 'var(--mantine-color-dark-6)',
          borderRadius: 6,
        }}
      >
        <Text size="sm" fw={600} mb={8}>
          Wiring Notes
        </Text>
        <Text size="xs" c="dimmed">
          • Run Romex from switch to Light 1 (NW) driver box
        </Text>
        <Text size="xs" c="dimmed">
          • Intermediate lights (2-4): connect all blacks, all whites, all grounds
        </Text>
        <Text size="xs" c="dimmed">
          • Last light (5 — SW): single cable, black-to-black, white-to-white, ground-to-ground
        </Text>
        <Text size="xs" c="dimmed">
          • Use cable clamps in knockout holes — don&apos;t run bare wire through metal
        </Text>
        <Text size="xs" c="dimmed">
          • Use LED-compatible dimmer (CL or LED+ rated) for the wall switch
        </Text>
      </div>
    </div>
  );
}

function LightTable({
  lights,
  onUpdate,
}: {
  lights: LightFixture[];
  onUpdate: (id: string, field: keyof LightFixture, value: string) => void;
}) {
  return (
    <Table
      striped
      highlightOnHover
      withTableBorder
      withColumnBorders
      styles={{
        table: { fontSize: '0.75rem' },
        th: { color: '#aaa', fontSize: '0.7rem', padding: '4px 8px' },
        td: { padding: '4px 8px' },
      }}
    >
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Light</Table.Th>
          <Table.Th>Position</Table.Th>
          <Table.Th>Status</Table.Th>
          <Table.Th>Color Temp</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {lights.map((light) => (
          <Table.Tr key={light.id}>
            <Table.Td>{light.label}</Table.Td>
            <Table.Td>
              <Badge size="xs" variant="light">
                {light.wall} — {light.position}
              </Badge>
            </Table.Td>
            <Table.Td>
              <Select
                size="xs"
                data={STATUS_OPTIONS}
                value={light.status}
                onChange={(val) => val && onUpdate(light.id, 'status', val)}
                styles={{ root: { width: 130 } }}
                allowDeselect={false}
              />
            </Table.Td>
            <Table.Td>
              <Select
                size="xs"
                data={COLOR_TEMP_OPTIONS}
                value={light.colorTemp}
                onChange={(val) => val && onUpdate(light.id, 'colorTemp', val)}
                styles={{ root: { width: 160 } }}
                allowDeselect={false}
              />
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

export default LightingTab;
