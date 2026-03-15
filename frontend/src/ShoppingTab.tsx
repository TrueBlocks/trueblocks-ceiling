import { Select, Table } from '@mantine/core';
import { BEADBOARD_FACE_WIDTH, DRYWALL_WIDTH } from './layoutUtils';
import type { MaterialType, CenteringMode, LayoutResult } from './layoutUtils';

interface ShoppingTabProps {
  material: MaterialType;
  centering: CenteringMode;
  layout: LayoutResult | null;
  onMaterialChange: (m: MaterialType) => void;
  onCenteringChange: (c: CenteringMode) => void;
}

const MATERIAL_OPTIONS: { value: MaterialType; label: string }[] = [
  { value: 'beadboard', label: '1×6 T&G Beadboard' },
  { value: 'drywall', label: 'Drywall (4×8 sheets)' },
];

const CENTERING_OPTIONS: { value: CenteringMode; label: string }[] = [
  { value: 'center-piece', label: 'Center a piece' },
  { value: 'center-joint', label: 'Center a joint' },
];

function ShoppingTab({
  material,
  centering,
  layout,
  onMaterialChange,
  onCenteringChange,
}: ShoppingTabProps) {
  const boardWidth = material === 'beadboard' ? BEADBOARD_FACE_WIDTH : DRYWALL_WIDTH;

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
        <Select
          size="xs"
          label="Material"
          data={MATERIAL_OPTIONS}
          value={material}
          onChange={(val) => val && onMaterialChange(val as MaterialType)}
          styles={{ root: { width: 190 }, label: { color: '#aaa', fontSize: '0.7rem' } }}
          allowDeselect={false}
        />
        <Select
          size="xs"
          label="Centering"
          data={CENTERING_OPTIONS}
          value={centering}
          onChange={(val) => val && onCenteringChange(val as CenteringMode)}
          styles={{ root: { width: 160 }, label: { color: '#aaa', fontSize: '0.7rem' } }}
          allowDeselect={false}
        />
      </div>

      {layout && (
        <>
          <div style={{ marginBottom: 8 }}>
            <span style={{ fontSize: '0.75rem', color: '#aaa' }}>
              {layout.totalCourses} {material === 'beadboard' ? 'courses' : 'columns'} ×{' '}
              {boardWidth}&quot;{' | '}
              Waste: {layout.wastePercent.toFixed(1)}%
            </span>
          </div>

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
                <Table.Th>Item</Table.Th>
                <Table.Th style={{ textAlign: 'right' }}>Qty</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {layout.shoppingList.map((item) => (
                <Table.Tr key={item.label}>
                  <Table.Td>{item.label}</Table.Td>
                  <Table.Td style={{ textAlign: 'right' }}>{item.count}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </>
      )}

      {!layout && (
        <p style={{ color: '#888', fontSize: '0.8rem' }}>
          Close the perimeter to see the shopping list.
        </p>
      )}
    </div>
  );
}

export default ShoppingTab;
export type { MaterialType, CenteringMode };
