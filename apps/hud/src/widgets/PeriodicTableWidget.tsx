import { useMemo, useState } from 'react';

interface ChemElement {
  z: number;
  sym: string;
  name: string;
  mass: string;
  cat: string;
  cfg: string;
  val: string;
}

// Complete 118 IUPAC elements: [atomicNumber, symbol, name, atomicMass, category, electronConfig, valency]
const RAW_ELEMENTS: Array<[number, string, string, string, string, string, string]> = [
  [1,'H','Hydrogen','1.008','Nonmetal','1s¹','1'],[2,'He','Helium','4.0026','Noble Gas','1s²','0'],
  [3,'Li','Lithium','6.94','Alkali Metal','[He] 2s¹','1'],[4,'Be','Beryllium','9.0122','Alkaline Earth','[He] 2s²','2'],
  [5,'B','Boron','10.81','Metalloid','[He] 2s² 2p¹','3'],[6,'C','Carbon','12.011','Nonmetal','[He] 2s² 2p²','4'],
  [7,'N','Nitrogen','14.007','Nonmetal','[He] 2s² 2p³','3, 5'],[8,'O','Oxygen','15.999','Nonmetal','[He] 2s² 2p⁴','2'],
  [9,'F','Fluorine','18.998','Halogen','[He] 2s² 2p⁵','1'],[10,'Ne','Neon','20.180','Noble Gas','[He] 2s² 2p⁶','0'],
  [11,'Na','Sodium','22.990','Alkali Metal','[Ne] 3s¹','1'],[12,'Mg','Magnesium','24.305','Alkaline Earth','[Ne] 3s²','2'],
  [13,'Al','Aluminum','26.982','Post-Transition','[Ne] 3s² 3p¹','3'],[14,'Si','Silicon','28.085','Metalloid','[Ne] 3s² 3p²','4'],
  [15,'P','Phosphorus','30.974','Nonmetal','[Ne] 3s² 3p³','3, 5'],[16,'S','Sulfur','32.06','Nonmetal','[Ne] 3s² 3p⁴','2, 4, 6'],
  [17,'Cl','Chlorine','35.45','Halogen','[Ne] 3s² 3p⁵','1, 3, 5, 7'],[18,'Ar','Argon','39.948','Noble Gas','[Ne] 3s² 3p⁶','0'],
  [19,'K','Potassium','39.098','Alkali Metal','[Ar] 4s¹','1'],[20,'Ca','Calcium','40.078','Alkaline Earth','[Ar] 4s²','2'],
  [21,'Sc','Scandium','44.956','Transition Metal','[Ar] 3d¹ 4s²','3'],[22,'Ti','Titanium','47.867','Transition Metal','[Ar] 3d² 4s²','2, 3, 4'],
  [23,'V','Vanadium','50.942','Transition Metal','[Ar] 3d³ 4s²','2..5'],[24,'Cr','Chromium','51.996','Transition Metal','[Ar] 3d⁵ 4s¹','2, 3, 6'],
  [25,'Mn','Manganese','54.938','Transition Metal','[Ar] 3d⁵ 4s²','2, 4, 7'],[26,'Fe','Iron','55.845','Transition Metal','[Ar] 3d⁶ 4s²','2, 3'],
  [27,'Co','Cobalt','58.933','Transition Metal','[Ar] 3d⁷ 4s²','2, 3'],[28,'Ni','Nickel','58.693','Transition Metal','[Ar] 3d⁸ 4s²','2, 3'],
  [29,'Cu','Copper','63.546','Transition Metal','[Ar] 3d¹⁰ 4s¹','1, 2'],[30,'Zn','Zinc','65.38','Transition Metal','[Ar] 3d¹⁰ 4s²','2'],
  [31,'Ga','Gallium','69.723','Post-Transition','[Ar] 3d¹⁰ 4s² 4p¹','3'],[32,'Ge','Germanium','72.630','Metalloid','[Ar] 3d¹⁰ 4s² 4p²','4'],
  [33,'As','Arsenic','74.922','Metalloid','[Ar] 3d¹⁰ 4s² 4p³','3, 5'],[34,'Se','Selenium','78.971','Nonmetal','[Ar] 3d¹⁰ 4s² 4p⁴','2, 4, 6'],
  [35,'Br','Bromine','79.904','Halogen','[Ar] 3d¹⁰ 4s² 4p⁵','1, 3, 5'],[36,'Kr','Krypton','83.798','Noble Gas','[Ar] 3d¹⁰ 4s² 4p⁶','0, 2'],
  [37,'Rb','Rubidium','85.468','Alkali Metal','[Kr] 5s¹','1'],[38,'Sr','Strontium','87.62','Alkaline Earth','[Kr] 5s²','2'],
  [39,'Y','Yttrium','88.906','Transition Metal','[Kr] 4d¹ 5s²','3'],[40,'Zr','Zirconium','91.224','Transition Metal','[Kr] 4d² 5s²','4'],
  [41,'Nb','Niobium','92.906','Transition Metal','[Kr] 4d⁴ 5s¹','3, 5'],[42,'Mo','Molybdenum','95.95','Transition Metal','[Kr] 4d⁵ 5s¹','2..6'],
  [43,'Tc','Technetium','(98)','Transition Metal','[Kr] 4d⁵ 5s²','4, 7'],[44,'Ru','Ruthenium','101.07','Transition Metal','[Kr] 4d⁷ 5s¹','3, 4, 8'],
  [45,'Rh','Rhodium','102.91','Transition Metal','[Kr] 4d⁸ 5s¹','3'],[46,'Pd','Palladium','106.42','Transition Metal','[Kr] 4d¹⁰','2, 4'],
  [47,'Ag','Silver','107.87','Transition Metal','[Kr] 4d¹⁰ 5s¹','1'],[48,'Cd','Cadmium','112.41','Transition Metal','[Kr] 4d¹⁰ 5s²','2'],
  [49,'In','Indium','114.82','Post-Transition','[Kr] 4d¹⁰ 5s² 5p¹','3'],[50,'Sn','Tin','118.71','Post-Transition','[Kr] 4d¹⁰ 5s² 5p²','2, 4'],
  [51,'Sb','Antimony','121.76','Metalloid','[Kr] 4d¹⁰ 5s² 5p³','3, 5'],[52,'Te','Tellurium','127.60','Metalloid','[Kr] 4d¹⁰ 5s² 5p⁴','2, 4, 6'],
  [53,'I','Iodine','126.90','Halogen','[Kr] 4d¹⁰ 5s² 5p⁵','1, 3, 5, 7'],[54,'Xe','Xenon','131.29','Noble Gas','[Kr] 4d¹⁰ 5s² 5p⁶','0, 2, 4, 6'],
  [55,'Cs','Cesium','132.91','Alkali Metal','[Xe] 6s¹','1'],[56,'Ba','Barium','137.33','Alkaline Earth','[Xe] 6s²','2'],
  [57,'La','Lanthanum','138.91','Lanthanide','[Xe] 5d¹ 6s²','3'],[58,'Ce','Cerium','140.12','Lanthanide','[Xe] 4f¹ 5d¹ 6s²','3, 4'],
  [59,'Pr','Praseodymium','140.91','Lanthanide','[Xe] 4f³ 6s²','3'],[60,'Nd','Neodymium','144.24','Lanthanide','[Xe] 4f⁴ 6s²','3'],
  [61,'Pm','Promethium','(145)','Lanthanide','[Xe] 4f⁵ 6s²','3'],[62,'Sm','Samarium','150.36','Lanthanide','[Xe] 4f⁶ 6s²','2, 3'],
  [63,'Eu','Europium','151.96','Lanthanide','[Xe] 4f⁷ 6s²','2, 3'],[64,'Gd','Gadolinium','157.25','Lanthanide','[Xe] 4f⁷ 5d¹ 6s²','3'],
  [65,'Tb','Terbium','158.93','Lanthanide','[Xe] 4f⁹ 6s²','3'],[66,'Dy','Dysprosium','162.50','Lanthanide','[Xe] 4f¹⁰ 6s²','3'],
  [67,'Ho','Holmium','164.93','Lanthanide','[Xe] 4f¹¹ 6s²','3'],[68,'Er','Erbium','167.26','Lanthanide','[Xe] 4f¹² 6s²','3'],
  [69,'Tm','Thulium','168.93','Lanthanide','[Xe] 4f¹³ 6s²','3'],[70,'Yb','Ytterbium','173.05','Lanthanide','[Xe] 4f¹⁴ 6s²','2, 3'],
  [71,'Lu','Lutetium','174.97','Lanthanide','[Xe] 4f¹⁴ 5d¹ 6s²','3'],[72,'Hf','Hafnium','178.49','Transition Metal','[Xe] 4f¹⁴ 5d² 6s²','4'],
  [73,'Ta','Tantalum','180.95','Transition Metal','[Xe] 4f¹⁴ 5d³ 6s²','5'],[74,'W','Tungsten','183.84','Transition Metal','[Xe] 4f¹⁴ 5d⁴ 6s²','4, 6'],
  [75,'Re','Rhenium','186.21','Transition Metal','[Xe] 4f¹⁴ 5d⁵ 6s²','4, 7'],[76,'Os','Osmium','190.23','Transition Metal','[Xe] 4f¹⁴ 5d⁶ 6s²','4, 8'],
  [77,'Ir','Iridium','192.22','Transition Metal','[Xe] 4f¹⁴ 5d⁷ 6s²','3, 4'],[78,'Pt','Platinum','195.08','Transition Metal','[Xe] 4f¹⁴ 5d⁹ 6s¹','2, 4'],
  [79,'Au','Gold','196.97','Transition Metal','[Xe] 4f¹⁴ 5d¹⁰ 6s¹','1, 3'],[80,'Hg','Mercury','200.59','Transition Metal','[Xe] 4f¹⁴ 5d¹⁰ 6s²','1, 2'],
  [81,'Tl','Thallium','204.38','Post-Transition','[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p¹','1, 3'],[82,'Pb','Lead','207.2','Post-Transition','[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p²','2, 4'],
  [83,'Bi','Bismuth','208.98','Post-Transition','[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p³','3, 5'],[84,'Po','Polonium','(209)','Post-Transition','[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p⁴','2, 4'],
  [85,'At','Astatine','(210)','Halogen','[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p⁵','1, 3, 5'],[86,'Rn','Radon','(222)','Noble Gas','[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p⁶','0'],
  [87,'Fr','Francium','(223)','Alkali Metal','[Rn] 7s¹','1'],[88,'Ra','Radium','(226)','Alkaline Earth','[Rn] 7s²','2'],
  [89,'Ac','Actinium','(227)','Actinide','[Rn] 6d¹ 7s²','3'],[90,'Th','Thorium','232.04','Actinide','[Rn] 6d² 7s²','4'],
  [91,'Pa','Protactinium','231.04','Actinide','[Rn] 5f² 6d¹ 7s²','4, 5'],[92,'U','Uranium','238.03','Actinide','[Rn] 5f³ 6d¹ 7s²','4, 6'],
  [93,'Np','Neptunium','(237)','Actinide','[Rn] 5f⁴ 6d¹ 7s²','3..6'],[94,'Pu','Plutonium','(244)','Actinide','[Rn] 5f⁶ 7s²','3..6'],
  [95,'Am','Americium','(243)','Actinide','[Rn] 5f⁷ 7s²','3'],[96,'Cm','Curium','(247)','Actinide','[Rn] 5f⁷ 6d¹ 7s²','3'],
  [97,'Bk','Berkelium','(247)','Actinide','[Rn] 5f⁹ 7s²','3, 4'],[98,'Cf','Californium','(251)','Actinide','[Rn] 5f¹⁰ 7s²','3'],
  [99,'Es','Einsteinium','(252)','Actinide','[Rn] 5f¹¹ 7s²','3'],[100,'Fm','Fermium','(257)','Actinide','[Rn] 5f¹² 7s²','3'],
  [101,'Md','Mendelevium','(258)','Actinide','[Rn] 5f¹³ 7s²','2, 3'],[102,'No','Nobelium','(259)','Actinide','[Rn] 5f¹⁴ 7s²','2, 3'],
  [103,'Lr','Lawrencium','(266)','Actinide','[Rn] 5f¹⁴ 7s² 7p¹','3'],[104,'Rf','Rutherfordium','(267)','Transition Metal','[Rn] 5f¹⁴ 6d² 7s²','4'],
  [105,'Db','Dubnium','(268)','Transition Metal','[Rn] 5f¹⁴ 6d³ 7s²','5'],[106,'Sg','Seaborgium','(269)','Transition Metal','[Rn] 5f¹⁴ 6d⁴ 7s²','6'],
  [107,'Bh','Bohrium','(270)','Transition Metal','[Rn] 5f¹⁴ 6d⁵ 7s²','7'],[108,'Hs','Hassium','(277)','Transition Metal','[Rn] 5f¹⁴ 6d⁶ 7s²','8'],
  [109,'Mt','Meitnerium','(278)','Transition Metal','[Rn] 5f¹⁴ 6d⁷ 7s²','3'],[110,'Ds','Darmstadtium','(281)','Transition Metal','[Rn] 5f¹⁴ 6d⁸ 7s²','2, 4'],
  [111,'Rg','Roentgenium','(282)','Transition Metal','[Rn] 5f¹⁴ 6d⁹ 7s²','1, 3'],[112,'Cn','Copernicium','(285)','Transition Metal','[Rn] 5f¹⁴ 6d¹⁰ 7s²','2'],
  [113,'Nh','Nihonium','(286)','Post-Transition','[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p¹','1, 3'],[114,'Fl','Flerovium','(289)','Post-Transition','[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p²','2, 4'],
  [115,'Mc','Moscovium','(290)','Post-Transition','[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p³','1, 3'],[116,'Lv','Livermorium','(293)','Post-Transition','[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p⁴','2'],
  [117,'Ts','Tennessine','(294)','Halogen','[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p⁵','1'],[118,'Og','Oganesson','(294)','Noble Gas','[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p⁶','0'],
];

const ELEMENTS: ChemElement[] = RAW_ELEMENTS.map(([z, sym, name, mass, cat, cfg, val]) => ({
  z,
  sym,
  name,
  mass,
  cat,
  cfg,
  val,
}));

const CAT_COLORS: Record<string, string> = {
  'Alkali Metal': '#f97316',
  'Alkaline Earth': '#eab308',
  'Transition Metal': '#38bdf8',
  'Post-Transition': '#818cf8',
  Metalloid: '#14b8a6',
  Nonmetal: '#10e898',
  Halogen: '#22d3ee',
  'Noble Gas': '#a855f7',
  Lanthanide: '#ec4899',
  Actinide: '#ef4444',
};

export function PeriodicTableWidget() {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ChemElement>(ELEMENTS[5]!); // Carbon default

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ELEMENTS;
    return ELEMENTS.filter(
      (el) =>
        el.name.toLowerCase().includes(q) ||
        el.sym.toLowerCase() === q ||
        String(el.z) === q ||
        el.cat.toLowerCase().includes(q)
    );
  }, [query]);

  const accentColor = CAT_COLORS[selected.cat] || 'var(--accent)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <input
        className="field"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search element, symbol, atomic # (1-118)..."
        style={{ fontSize: 12, padding: '6px 9px' }}
      />

      {/* Selected Element Inspector */}
      <div
        className="card"
        style={{
          padding: '8px 10px',
          borderColor: accentColor,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 10,
            border: `1.5px solid ${accentColor}`,
            background: 'rgba(255,255,255,0.04)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: 9, color: 'var(--muted)', lineHeight: 1 }}>{selected.z}</span>
          <span style={{ fontSize: 17, fontWeight: 800, color: accentColor, lineHeight: 1.1 }}>
            {selected.sym}
          </span>
        </div>
        <div style={{ minWidth: 0, fontSize: 11, lineHeight: 1.45 }}>
          <div style={{ fontWeight: 800, fontSize: 13, color: '#fff' }}>
            {selected.name} <span style={{ color: accentColor, fontSize: 10.5 }}>({selected.cat})</span>
          </div>
          <div style={{ color: '#cbd5e1' }}>
            Mass: <b>{selected.mass}</b> • Valency: <b>{selected.val}</b>
          </div>
          <div style={{ color: 'var(--muted)', fontSize: 10.5 }}>{selected.cfg}</div>
        </div>
      </div>

      {/* Scrollable 118-Element Compact Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(6, 1fr)',
          gap: 4,
          maxHeight: 145,
          overflowY: 'auto',
          paddingRight: 2,
        }}
      >
        {filtered.map((el) => {
          const col = CAT_COLORS[el.cat] || 'var(--accent)';
          const active = el.z === selected.z;
          return (
            <button
              key={el.z}
              type="button"
              onClick={() => setSelected(el)}
              title={`${el.z} ${el.name} (${el.mass})`}
              style={{
                borderRadius: 7,
                padding: '4px 2px',
                border: `1px solid ${active ? col : 'rgba(255,255,255,0.1)'}`,
                background: active ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.03)',
                color: '#fff',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: 8, color: 'var(--muted)', lineHeight: 1 }}>{el.z}</span>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: col, lineHeight: 1.15 }}>
                {el.sym}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
