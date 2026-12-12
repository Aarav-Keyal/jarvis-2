import { useState } from 'react';

type CategoryKey = 'length' | 'mass' | 'temperature' | 'speed' | 'data' | 'base';

const LINEAR_UNITS: Record<
  Exclude<CategoryKey, 'temperature' | 'base'>,
  Record<string, { label: string; toBase: number }>
> = {
  length: {
    mm: { label: 'Millimeter (mm)', toBase: 0.001 },
    cm: { label: 'Centimeter (cm)', toBase: 0.01 },
    m: { label: 'Meter (m)', toBase: 1 },
    km: { label: 'Kilometer (km)', toBase: 1000 },
    in: { label: 'Inch (in)', toBase: 0.0254 },
    ft: { label: 'Foot (ft)', toBase: 0.3048 },
    mi: { label: 'Mile (mi)', toBase: 1609.344 },
  },
  mass: {
    mg: { label: 'Milligram (mg)', toBase: 0.000001 },
    g: { label: 'Gram (g)', toBase: 0.001 },
    kg: { label: 'Kilogram (kg)', toBase: 1 },
    lb: { label: 'Pound (lb)', toBase: 0.45359237 },
  },
  speed: {
    ms: { label: 'm/s', toBase: 1 },
    kmh: { label: 'km/h', toBase: 1 / 3.6 },
    mph: { label: 'mph', toBase: 0.44704 },
  },
  data: {
    b: { label: 'Bytes (B)', toBase: 1 },
    kb: { label: 'Kilobytes (KB)', toBase: 1024 },
    mb: { label: 'Megabytes (MB)', toBase: 1024 ** 2 },
    gb: { label: 'Gigabytes (GB)', toBase: 1024 ** 3 },
    tb: { label: 'Terabytes (TB)', toBase: 1024 ** 4 },
  },
};

function convertTemp(val: number, from: string, to: string): number {
  let c = val;
  if (from === 'F') c = ((val - 32) * 5) / 9;
  else if (from === 'K') c = val - 273.15;
  if (to === 'C') return c;
  if (to === 'F') return (c * 9) / 5 + 32;
  return c + 273.15;
}

export function ConverterWidget() {
  const [cat, setCat] = useState<CategoryKey>('length');
  const [rawVal, setRawVal] = useState('1');
  const [fromUnit, setFromUnit] = useState('km');
  const [toUnit, setToUnit] = useState('m');
  const [baseIn, setBaseIn] = useState('42');
  const [baseFrom, setBaseFrom] = useState<10 | 2 | 16 | 8>(10);

  const selectCategory = (next: CategoryKey) => {
    setCat(next);
    if (next === 'length') {
      setFromUnit('km');
      setToUnit('m');
    } else if (next === 'mass') {
      setFromUnit('kg');
      setToUnit('g');
    } else if (next === 'temperature') {
      setFromUnit('C');
      setToUnit('K');
    } else if (next === 'speed') {
      setFromUnit('kmh');
      setToUnit('ms');
    } else if (next === 'data') {
      setFromUnit('gb');
      setToUnit('mb');
    }
  };

  let output = '--';
  if (cat !== 'base') {
    const num = Number(rawVal);
    if (Number.isFinite(num)) {
      if (cat === 'temperature') {
        const res = convertTemp(num, fromUnit, toUnit);
        output = Number(res.toPrecision(7)).toString();
      } else {
        const table = LINEAR_UNITS[cat];
        const f = table[fromUnit]?.toBase ?? 1;
        const t = table[toUnit]?.toBase ?? 1;
        output = Number(((num * f) / t).toPrecision(8)).toString();
      }
    }
  }

  const parsedInt = Number.parseInt(baseIn.trim() || '0', baseFrom);
  const validInt = Number.isFinite(parsedInt) && !Number.isNaN(parsedInt);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {(
          [
            ['length', 'Length'],
            ['mass', 'Mass'],
            ['temperature', 'Temp'],
            ['speed', 'Speed'],
            ['data', 'Data'],
            ['base', 'DEC/BIN/HEX'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            className={`btn-pill${cat === k ? ' on' : ''}`}
            style={{ padding: '3px 8px', fontSize: 10.5 }}
            onClick={() => selectCategory(k)}
          >
            {lbl}
          </button>
        ))}
      </div>

      {cat === 'base' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <select
              className="field"
              style={{ width: 92, fontSize: 12 }}
              value={baseFrom}
              onChange={(e) => setBaseFrom(Number(e.target.value) as 10 | 2 | 16 | 8)}
            >
              <option value={10}>DEC</option>
              <option value={2}>BIN</option>
              <option value={16}>HEX</option>
              <option value={8}>OCT</option>
            </select>
            <input
              className="field"
              value={baseIn}
              onChange={(e) => setBaseIn(e.target.value)}
              placeholder="Enter value"
            />
          </div>
          <div className="card" style={{ fontSize: 11.5, display: 'grid', gap: 4, fontFamily: 'monospace' }}>
            <div>DEC: <b style={{ color: 'var(--accent)' }}>{validInt ? parsedInt.toString(10) : '--'}</b></div>
            <div>BIN: <b>{validInt ? parsedInt.toString(2) : '--'}</b></div>
            <div>HEX: <b>{validInt ? parsedInt.toString(16).toUpperCase() : '--'}</b></div>
            <div>OCT: <b>{validInt ? parsedInt.toString(8) : '--'}</b></div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="field"
              type="number"
              value={rawVal}
              onChange={(e) => setRawVal(e.target.value)}
              style={{ flex: 1 }}
            />
            <select
              className="field"
              style={{ flex: 1, fontSize: 12 }}
              value={fromUnit}
              onChange={(e) => setFromUnit(e.target.value)}
            >
              {cat === 'temperature' ? (
                <>
                  <option value="C">Celsius (°C)</option>
                  <option value="F">Fahrenheit (°F)</option>
                  <option value="K">Kelvin (K)</option>
                </>
              ) : (
                Object.entries(LINEAR_UNITS[cat]).map(([uk, info]) => (
                  <option key={uk} value={uk}>
                    {info.label}
                  </option>
                ))
              )}
            </select>
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <div
              className="card"
              style={{
                flex: 1,
                padding: '7px 10px',
                fontWeight: 800,
                fontSize: 15,
                color: 'var(--accent)',
              }}
            >
              {output}
            </div>
            <select
              className="field"
              style={{ flex: 1, fontSize: 12 }}
              value={toUnit}
              onChange={(e) => setToUnit(e.target.value)}
            >
              {cat === 'temperature' ? (
                <>
                  <option value="C">Celsius (°C)</option>
                  <option value="F">Fahrenheit (°F)</option>
                  <option value="K">Kelvin (K)</option>
                </>
              ) : (
                Object.entries(LINEAR_UNITS[cat]).map(([uk, info]) => (
                  <option key={uk} value={uk}>
                    {info.label}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      )}
    </div>
  );
}
