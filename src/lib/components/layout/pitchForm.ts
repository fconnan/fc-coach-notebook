export type PitchFormKey = 'stripe' | 'around' | 'ink' | 'lines' | 'shade' | 'buts' | 'goal' | 'foot8' | 'trace';
export type PitchFormHeld = Partial<Record<PitchFormKey, boolean>>;

export interface PitchFormModel {
  stripe: string;
  around: string;
  ink: string;
  lines: number;
  shade: string;
  buts: boolean;
  goal: string;
  foot8: boolean;
  trace: string;
}
