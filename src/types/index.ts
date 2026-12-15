import type { Dimension } from '../drawing/dimensions';
import type { DrawingView } from '../drawing/layout';
import type { Detail, Section } from '../drawing/extraViews';


export interface Point {
  x: number;
  y: number;
  row?: number; // For grid based pathfinding
  col?: number; // For grid based pathfinding
}

export type PortFlowType = 'input' | 'output' | 'bidirectional';

export type ConnectorType = 
  | 'generic'
  
  // 1. Ana Analog Kamera Arayüzleri (Proprietary)
  | 'brigade-vbv-4pin'         // Tip A: VBV (Select Series)
  | 'brigade-vbv-5pin-shutter' // Tip B: VBV Shutter
  | 'brigade-elite-4pin'       // Tip C: BE (Elite Series)
  | 'brigade-backeye-360'      // 360 Kamera

  // 2. Endüstriyel ve Network (Standartlar)
  | 'm12-d-coded-4pin'         // Tip D: Ethernet (Network/MDR)
  | 'm12-a-coded-5pin'         // Tip E: Power/Analog
  | 'm12-a-coded-8pin'         // Tip E: Power/Analog (8-Pin)
  | 'fakra-c-blue'             // Tip F: GPS
  | 'fakra-d-purple'           // Tip F: GSM
  | 'fakra-e-green'            // Tip F: Video

  // 3. Ağır Hizmet Tır/Dorse (Bulkhead)
  | 'sp7-heavy-duty'           // Tip G: 7-Pin Heavy Duty
  | 'mdr-15pin-heavy-duty'     // Tip H: 15-Pin (Omnivue/MDR)

  // 4. Legacy ve Genel AV
  | 'rca-connector'            // Tip I: RCA (Phono)
  | 'bnc-connector'            // Tip J: BNC

  // 5. Dahili ve Güç (Flying Leads)
  | 'flying-lead-power'        // Tip K: Power (Open Wire)
  | 'flying-lead-trigger'      // Tip K: Trigger (Open Wire)
  | 'terminal-block'           // Tip K: Sonlandırma
  | 'd-sub-db9'                // Tip L: DB9
  | 'd-sub-db15'               // Tip L: DB15
  | 'd-sub-db25'               // Tip L: DB25

  // 6. Sensör ve Radar (Detection)
  | 'ultrasonic-sensor-2pin'   // Tip M: Backscan/Sidescan (2-Pin)
  | 'ultrasonic-sensor-3pin'   // Tip M: Backscan/Sidescan (3-Pin)
  | 'deutsch-dt04-2pin'        // Tip N: Radar/Backsense (2-Pin)
  | 'deutsch-dt04-3pin'        // Tip N: Radar/Backsense (3-Pin)
  | 'deutsch-dt04-4pin'        // Tip N: Radar/Backsense (4-Pin)
  | 'deutsch-dt04-6pin'        // Tip N: Radar/Backsense (6-Pin)
  | 'amp-superseal-1.5'        // Tip O: ECU Connections

  // 7. Veri ve İletişim (Data/CAN)
  | 'can-bus-j1939'            // Tip P: CAN Bus
  | 'obd2-16pin'               // Tip Q: OBD-II
  | 'usb-type-a'               // Tip R: USB Type-A
  | 'usb-mini-b'               // Tip R: USB Mini-B

  // 8. RF ve Anten (Wireless/GPS)
  | 'sma-connector'            // Tip S: SMA (GPS/4G)
  | 'rp-sma-connector'         // Tip S: RP-SMA (Wi-Fi)
  | 'tnc-connector'            // Tip T: TNC (Kablosuz Video)

  // 9. Dahili ECU ve Panel
  | 'molex-minifit'            // Tip V: Molex Mini-Fit
  | 'molex-microfit'           // Tip V: Molex Micro-Fit
  | 'jst-xh'                   // Tip W: JST XH
  | 'jst-ph'                   // Tip W: JST PH

  // 10. Aksesuar ve Güç
  | 'fuse-holder-blade'        // Tip X: Sigorta Yuvası
  | 'relay-socket-5pin'        // Tip Y: Röle Soketi
  | 'ring-terminal';           // Tip Z: Şase Pabucu

export interface PortPin {
  id: string;
  pin: string;
  color: string;       // wire colour, free text
  description: string; // what the pin does
}

/** Connector face picture and pinout of a port; shown on sheets as a port detail card. */
export interface PortDetail {
  image?: string; // data URL, long side <= 800 px
  pins: PortPin[];
}

/** A detail card placed on a sheet. Content comes from the template port. */
export interface PortCard {
  id: string;
  instanceId: string;
  portId: string;
  x: number;
  y: number;
  scale: number; // 0.5 .. 3
}

/** A point where cable branches meet. A branch end uses `instanceId = junction.id`, `portId = 'junction'`. */
export interface Junction {
  id: string;
  x: number;
  y: number;
}

export interface PortDefinition {
  id: string;
  label: string;
  x: number; // Percentage (0-100) relative to image width
  y: number; // Percentage (0-100) relative to image height
  type: PortFlowType;
  connectorType: ConnectorType;
  direction?: 'top' | 'bottom' | 'left' | 'right'; // New: Explicit exit direction
  isPower?: boolean; 
  isGround?: boolean; // New: Grounding flag
  powerType?: 'AC' | 'DC'; 
  voltage?: string;        
  amperage?: string;
  customColor?: string; // New: Custom color override
  detail?: PortDetail;
  /** Drawn on the port view only; x and y are then unused on the normal view. */
  portOnly?: boolean;
}

export interface ProductTemplate {
  id: string;
  name: string;
  modelNumber?: string;
  description?: string;
  /** How the library is sorted: what kind of part, who makes it, free labels. */
  category?: string;
  manufacturer?: string;
  tags?: string[];
  imageUrl: string;
  width: number; // visual width in px
  height: number; // visual height in px
  physicalWidth?: number; // width in mm
  ports: PortDefinition[];
  isBlock?: boolean; // New: Marks if this template is a saved block/group
  /** Other pictures of the part, each with its own port positions. */
  views?: PartView[];
  /** Only in parts saved before there could be several views: the one view, which is `views[0]` with id `port`. */
  portView?: PortView;
  /** Set on the copy of a part that shows its port view: the id of the part it comes from. */
  variantOf?: string;
  /** A drawn shape of a general diagram (see utils/shapes.ts); it is no purchasable part. */
  shape?: string;
}

/** Another picture of a part (its connector side, its back...). The ports are the part's own; a view says where each one lies on it. */
export interface PartView extends PortView {
  /** `port` for the first one a part ever had; others get `v` and eight hex digits. */
  id: string;
  /** Own name; without one the view is called by its place in the list. */
  name?: string;
}

export interface PortView {
  imageUrl: string;
  width: number;
  height: number;
  /** Position in percent of the port picture, by port id; a port not listed is not on this view. */
  positions: Record<string, { x: number; y: number }>;
}

export interface LibraryMetadata {
  id: string;
  name: string;
  createdAt: string;
}

export interface InstanceLabelConfig {
  visible: boolean;
  fontSize: number;
  color: string;
  backgroundColor: string;
  position: 'bottom' | 'top' | 'center';
}

export interface ProductInstance {
  id: string;
  templateId: string;
  x: number;
  y: number;
  width?: number; // New: optional override for width
  height?: number; // New: optional override for height
  rotation?: number; // Rotation in degrees
  mirrored?: boolean; // Horizontal flip
  labelConfig?: InstanceLabelConfig; // Custom label settings
  number?: string; // Custom component number (shown on the badge); empty = automatic
  locked?: boolean;
  hidden?: boolean;
  groupId?: string;
  /** Set on a second picture (the port view) of another item: same device, so it has its number and is not listed again. */
  viewOf?: string;
  /** Text inside a diagram shape, and its colours. */
  text?: string;
  fill?: string;
  stroke?: string;
  /** The row of a project data table this item shows; `key` is the value in the table's key column. */
  data?: { table: string; key: string };
}

/** A table taken from an Excel or CSV file; the first row of the file named the columns. */
export interface DataTable {
  id: string;
  name: string;
  columns: string[];
  rows: string[][];
  /** Index of the column whose values tell rows apart. */
  keyColumn: number;
}

export type ConnectionShape = 'curved' | 'straight' | 'orthogonal';
export type LineStyle = 'solid' | 'dashed' | 'dotted';

export interface Connection {
  id: string;
  fromInstanceId: string;
  fromPortId: string;
  toInstanceId: string;
  toPortId: string;
  label?: string;
  color?: string;
  shape?: ConnectionShape; 
  lineStyle?: LineStyle; // New: Dashed, dotted, solid
  cornerRadius?: number; // New: For orthogonal rounding
  controlPoints?: Point[]; 
  strokeWidth?: 'thin' | 'normal' | 'thick'; // New
  arrowHead?: 'none' | 'start' | 'end' | 'both'; // New
  locked?: boolean;
  hidden?: boolean;
}

export interface AnalysisResult {
  summary: string;
  warnings: string[];
}

export interface CustomField {
  id: string;
  label: string;
  /** Heading per document language; `label` is used when a language has none. */
  labels?: { tr?: string; en?: string };
  value: string;
}

export interface ExternalPart {
  id: string;
  name: string;
  count: number;
}

export interface Zone {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  locked?: boolean;
  hidden?: boolean;
  groupId?: string;
}

export interface TextNode {
  id: string;
  content: string;
  x: number;
  y: number;
  fontSize: number;
  color: string;
  locked?: boolean;
  hidden?: boolean;
  groupId?: string;
}

export interface Comment {
  id: string;
  x: number;
  y: number;
  content: string;
  color: string;
  timestamp: string;
  isResolved?: boolean;
  locked?: boolean;
  hidden?: boolean;
  groupId?: string;
}

// --- NEW PAGE INTERFACE ---
export interface Page {
    id: string;
    name: string;
    instances: ProductInstance[];
    connections: Connection[];
    zones: Zone[];
    textNodes: TextNode[];
    comments: Comment[];
    order: number;
    portCards?: PortCard[];
    junctions?: Junction[];
    /** Per-page drawing number; when empty the number comes from the project protocol/document no. */
    drawingNo?: string;
    /** Per-page parts table visibility; when unset the project-level hideBom applies. */
    hideBom?: boolean;
    /** Set on a drawing page: views of a 3D model instead of wiring items. */
    drawing?: PageDrawing;
}

export interface HistoryState {
  pages: Page[];
  activePageId: string;
  templates: ProductTemplate[];
  metadata?: ProjectMetadata;
}

export interface HistorySnapshot {
  id: string;
  name: string;
  timestamp: string;
  state: HistoryState;
}

export type PaperSize = 'A3' | 'A4' | 'A6';
export type Orientation = 'landscape' | 'portrait';

export interface RevisionEntry {
  id: string;
  rev: string;          // e.g. "Rev-0", "Draft-1"
  date: string;
  description: string;
  by: string;
  chkd: string;
}

/** AAA-BBB-CCC-DDD-XXX-YY Rev-PP-R (see Document Numbering and Revisioning System). */
export interface DocNumbering {
  enabled: boolean;
  originator: string;   // AAA  document originator
  type: string;         // BBB  document type
  discipline: string;   // CCC  document discipline
  location: string;     // DDD  location / area code
  sequence: string;     // XXX  sequential number
  sheetFromPage: boolean; // YY  sheet number (optional) = page number of the drawing
  phase: string;        // PP   project phase (P0–P9)
  revision: string;     // R    revision number
}

export interface PageDrawing {
  modelId: string;
  scale: number;
  views: DrawingView[];
  dimensions: Dimension[];
  sections?: Section[];
  details?: Detail[];
  /** Paper (mm) and projection the view positions were made for; when either changes the sheet is laid out again. */
  laidOutFor?: string;
  /** Title block notes of this sheet; wiring pages share `ProjectMetadata.technicalNotes`. */
  notes?: string;
  /** Free notes placed on the sheet, with an optional arrow to a point. Paper mm. */
  callouts?: Callout[];
  /** For the mass printed on the sheet. */
  /** Set: the flat pattern of the sheet part is shown; `k` places the neutral line of its bends. */
  flat?: { x: number; y: number; k: number };
  material?: { id: string; density: number };
  /** Set on an assembly sheet: `modelId` is the whole assembly, `views` holds its isometric view. */
  exploded?: ExplodedLayout;
}

export interface ExplodedLayout {
  assembly: string;
  /** Paper position of the assembly centre in the exploded view. */
  x: number;
  y: number;
  /** How far each part was moved (model mm), by model id. A part without one gets an automatic offset. */
  offsets: Record<string, [number, number, number]>;
  /** Balloons the user placed, by part name. */
  balloons: Record<string, [number, number]>;
}

export interface Callout {
  id: string;
  text: string;
  x: number;
  y: number;
  tip?: [number, number];
  /** Set: the note is a surface finish symbol with its lower point at x, y; `text` is its value. */
  finish?: 'any' | 'machined' | 'raw';
  /** Set: a datum feature; `text` is its letter, x, y the box and `tip` the point on the edge. */
  datum?: boolean;
  /** Set: a feature control frame; `text` is the tolerance value. */
  gdt?: import('../drawing/gdt').Gdt;
}

export interface ProjectMetadata {
  dataTables?: DataTable[];
  /** Projection method on drawing pages. Missing: 'first' (ISO). */
  projection?: 'first' | 'third';
  /** Language of everything printed on the sheets. Missing in older projects: 'tr'. */
  docLanguage?: 'tr' | 'en';
  projectName: string;
  companyName: string;
  companyLogo: string | null;
  customerName?: string; // New: Customer Name
  customerNo?: string;   // customer number / code shown next to the customer in the legend
  preparedBy: string;
  approvedBy: string;
  documentNo: string;
  scale: string; // Display string like "1:100"
  pixelScale: number; // Pixels per mm
  paperSize: PaperSize; // New: A4, A3, A6
  orientation: Orientation; // New: landscape, portrait
  revision: string;
  date: string;
  technicalNotes?: string;
  drawingName?: string;   // title block: DRAWING NAME (project name stays PROJECT NAME)
  checkedBy?: string;
  drawnDate?: string;
  checkedDate?: string;
  approvedDate?: string;
  revisions?: RevisionEntry[];
  docNumbering?: DocNumbering;
  /** @deprecated Headings without a language, written by older versions. Kept in the file, not shown. */
  legendLabels?: Record<string, string>;
  /** Title-block headings the user typed, per document language and keyed by heading id (`doc.title.*`). */
  legendHeadings?: Partial<Record<'tr' | 'en', Record<string, string>>>;
  /** Order of the three main title-block sections / of the extra-info cells. */
  /** Hidden heading ids (deleted headings; restorable from the legend toolbar). */
  legendHidden?: string[];
  /** Cell sizes in legend px: section/cell widths by id, plus 'mainH' / 'extraH' row heights. */
  legendSizes?: Record<string, number>;
  /** Parts/numbers table (BOM) removed from the sheet; restorable from the legend toolbar. */
  hideBom?: boolean;
  /** User legend size factor (1 = default width); still limited so the legend fits the sheet. */
  legendScale?: number;
  /** Where the user dragged the title block and the parts list; unset = stacked in the bottom right corner. */
  titleBlockPos?: SheetPos;
  bomPos?: SheetPos;
  hideTitleBlock?: boolean;
  hideFrame?: boolean;
  legendOrder?: string[];
  legendExtraOrder?: string[];
  customFields: CustomField[];
  externalParts: ExternalPart[];
}


/** Distance to the sheet's right and bottom edges, in sheet px. */
export interface SheetPos { right: number; bottom: number }

export type ColorPalette = 'weave' | 'ocean' | 'forest' | 'royal' | 'monochrome';

export interface AppSettings {
    theme: 'light' | 'dark';
    language: 'tr' | 'en';
    palette: ColorPalette; // ID of the color palette
    geminiApiKey?: string; // User-supplied, stored locally only
}

// Complete Project Data Structure for Export/Save
/** A 3D model kept with the project. `step` is the gzip-compressed STEP file as base64. */
export interface ProjectModel {
  id: string;
  name: string;
  step: string;
  /** SolidCraft design name; set for models received through the inbox. */
  source?: string;
  /** Connection points marked on the model; `n` is the surface direction at the point. */
  ports?: ModelPort[];
  /** Set for the parts of an assembly sent from SolidCraft, and for the whole assembly (`part: null`). */
  assembly?: { name: string; part: string | null };
}

export interface ModelPort {
  id: string;
  label: string;
  p: [number, number, number];
  n: [number, number, number];
}

export interface ProjectData {
  metadata: ProjectMetadata;
  pages: Page[];
  templates: ProductTemplate[];
  version: string; // e.g., "1.0.0"
  models?: ProjectModel[];
}

// Visual Guide Lines for Smart Alignment
export interface AlignmentGuide {
  type: 'horizontal' | 'vertical';
  pos: number; // The x or y coordinate
  start: number; // Start of the line (e.g., top y for a vertical line)
  end: number;   // End of the line
}

const LOCALIZED_CONNECTORS = new Set<ConnectorType>([
  'generic',
  'fakra-c-blue',
  'fakra-d-purple',
  'fakra-e-green',
  'flying-lead-power',
  'flying-lead-trigger',
  'terminal-block',
  'ultrasonic-sensor-2pin',
  'ultrasonic-sensor-3pin',
  'fuse-holder-blade',
  'relay-socket-5pin',
  'ring-terminal',
]);

/** Connector name in the language of `t`; trade names are the same in every language. */
export const connectorLabel = (type: ConnectorType, t: (key: string) => string): string =>
  LOCALIZED_CONNECTORS.has(type) ? t(`connector.${type.replace(/\./g, '_')}`) : CONNECTOR_LABELS[type];

/** English names; show them through `connectorLabel`. */
export const CONNECTOR_LABELS: Record<ConnectorType, string> = {
  'generic': 'Generic / Unspecified',

  // 1. Ana Analog (Proprietary)
  'brigade-vbv-4pin': 'VBV 4-Pin (Select Series)',
  'brigade-vbv-5pin-shutter': 'VBV 5-Pin (Shutter)',
  'brigade-elite-4pin': 'BE 4-Pin (Elite Series Waterproof)',
  'brigade-backeye-360': 'Brigade 360 BN360 Port',

  // 2. Endüstriyel (Standartlar)
  'm12-d-coded-4pin': 'M12 Ethernet (D-Coded 4-Pin)',
  'm12-a-coded-5pin': 'M12 Power/Analog (A-Coded 5-Pin)',
  'm12-a-coded-8pin': 'M12 Power/Analog (A-Coded 8-Pin)',
  'fakra-c-blue': 'FAKRA C (Blue - GPS)',
  'fakra-d-purple': 'FAKRA D (Purple - GSM)',
  'fakra-e-green': 'FAKRA E (Green - Video)',

  // 3. Ağır Hizmet
  'sp7-heavy-duty': 'SP-7 Heavy Duty (7-Pin)',
  'mdr-15pin-heavy-duty': 'MDR/Omnivue Heavy Duty (15-Pin)',

  // 4. Legacy / AV
  'rca-connector': 'RCA (Phono)',
  'bnc-connector': 'BNC (Bayonet)',

  // 5. Dahili / Güç (Flying Leads)
  'flying-lead-power': 'Flying Lead (Power +/-)',
  'flying-lead-trigger': 'Flying Lead (Trigger/Signal)',
  'terminal-block': 'Terminal Block',
  'd-sub-db9': 'D-Sub DB9 (Serial/MDR)',
  'd-sub-db15': 'D-Sub DB15 (VGA/MDR)',
  'd-sub-db25': 'D-Sub DB25 (Parallel/Expansion)',

  // 6. Sensör (Detection)
  'ultrasonic-sensor-2pin': 'Ultrasonic Sensor (2-Pin Waterproof)',
  'ultrasonic-sensor-3pin': 'Ultrasonic Sensor (3-Pin Waterproof)',
  'deutsch-dt04-2pin': 'Deutsch DT04 (2-Pin)',
  'deutsch-dt04-3pin': 'Deutsch DT04 (3-Pin)',
  'deutsch-dt04-4pin': 'Deutsch DT04 (4-Pin)',
  'deutsch-dt04-6pin': 'Deutsch DT04 (6-Pin)',
  'amp-superseal-1.5': 'AMP Superseal 1.5 Series',

  // 7. Veri / CAN
  'can-bus-j1939': 'CAN Bus (J1939)',
  'obd2-16pin': 'OBD-II (16-Pin Diag)',
  'usb-type-a': 'USB Type-A',
  'usb-mini-b': 'USB Mini-B',

  // 8. RF / Anten
  'sma-connector': 'SMA (GPS/4G)',
  'rp-sma-connector': 'RP-SMA (Wi-Fi)',
  'tnc-connector': 'TNC (Kablosuz Video)',

  // 9. Dahili ECU
  'molex-minifit': 'Molex Mini-Fit',
  'molex-microfit': 'Molex Micro-Fit',
  'jst-xh': 'JST XH Series',
  'jst-ph': 'JST PH Series',

  // 10. Aksesuar
  'fuse-holder-blade': 'Fuse Holder (Blade)',
  'relay-socket-5pin': 'Relay Socket (Automotive)',
  'ring-terminal': 'Ground Ring Terminal'
};