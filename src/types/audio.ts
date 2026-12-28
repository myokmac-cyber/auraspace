export type ProfileId = 'dynamic' | 'movie' | 'music' | 'game' | 'voice' | 'custom';

export type SourceType = 'demo' | 'file' | 'mic';

export type DemoTrackId = 'cinema' | 'vocal' | 'acoustic' | 'club';

export type RepeatMode = 'off' | 'all' | 'one';

export type TodorokiMode = 'off' | 'low' | 'high';

export interface TimeAlignmentSettings {
  enabled: boolean;
  /** Distance from listener to Left speaker in cm (20..300) */
  leftCm: number;
  /** Distance from listener to Right speaker in cm (20..300) */
  rightCm: number;
}

export interface SavedTrackMeta {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  addedAt: number;
  /** Top-level folder name when imported from a directory (e.g. "Road Trip"). */
  folderName?: string;
  /** Relative path inside the imported directory (e.g. "Road Trip/Disc 1/track.mp3"). */
  relativePath?: string;
}

export interface FolderSummary {
  name: string;
  count: number;
  totalBytes: number;
  isLinked: boolean;
  isUnfiled?: boolean;
}

export interface ImportProgress {
  done: number;
  total: number;
  folderName?: string;
}

export interface SpatialPosition {
  /** Horizontal angle in degrees: -180 to 180 (0 is front center) */
  azimuth: number;
  /** Vertical elevation in degrees: -30 to 90 (0 is ear level, 90 is overhead) */
  elevation: number;
  /** Perceived distance from listener: 0.4 (intimate) to 1.0 (wide stage) */
  distance: number;
}

export interface DspSettings {
  powerOn: boolean;
  profile: ProfileId;
  /** 10-band gains in dB (-12 to +12) */
  bands: number[];
  /** Preamp output trim in dB (-12 to +12) */
  preampDb: number;
  /** Surround virtualizer intensity: 0 to 100 */
  surroundVirtualizer: number;
  /** Dialogue enhancer intensity: 0 to 100 */
  dialogueEnhancer: number;
  /** Bass boost intensity: 0 to 100 */
  bassBoost: number;
  /** Intelligent volume leveler on/off */
  volumeLeveler: boolean;
  /** Volume leveler compression amount: 0 to 100 */
  levelerAmount: number;
  /** Room ambience / reverb blend: 0 to 100 */
  roomSize: number;
  /** Pioneer Sound Tune inspired Super "Todoroki" Sound mode */
  todoroki: TodorokiMode;
  /** Stereo Time Alignment (speaker distance delay compensation) */
  timeAlignment: TimeAlignmentSettings;
  /** Spatial 3D soundstage coordinates */
  spatial: SpatialPosition;
  /** Active graphic EQ preset key */
  eqPresetName: string;
}

export interface ProfileDefinition {
  id: ProfileId;
  name: string;
  tagline: string;
  description: string;
  settings: Omit<DspSettings, 'powerOn' | 'profile'>;
}

export interface GraphicPreset {
  id: string;
  name: string;
  bands: number[];
  isCustom?: boolean;
  surroundVirtualizer?: number;
  dialogueEnhancer?: number;
  bassBoost?: number;
  volumeLeveler?: boolean;
  roomSize?: number;
  preampDb?: number;
  todoroki?: TodorokiMode;
  timeAlignment?: TimeAlignmentSettings;
}

export interface DemoTrack {
  id: DemoTrackId;
  title: string;
  subtitle: string;
  durationHint: string;
  bpm: number;
}

export interface MeterSnapshot {
  peakDb: number;
  rmsDb: number;
  clipping: boolean;
  reductionDb: number;
}

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'] as const;
