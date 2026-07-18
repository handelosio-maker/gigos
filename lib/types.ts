/** Serializable input for create/update gig server actions. */
export interface GigInput {
  client: string;
  gigTitle: string;
  platform: string;
  status: string;
  fitScore: number | null;
  budgetFit: string;
  location?: string | null;
  engagement?: string | null;
  scope?: string | null;
  budget?: string | null;
  rateType?: string | null;
  valueAmount?: number | null;
  proposalUrl?: string | null;
  briefUrl?: string | null;
  isProposalReady: boolean;
  pitchVariant?: string | null;
  proposalPdfPath?: string | null;
  nextAction?: string | null;
  /** yyyy-MM-dd from a <input type="date">, or null. */
  nextActionDue?: string | null;
  notes?: string | null;
  /** when set, creating the application promotes this scout_gigs row. */
  scoutGigId?: string | null;
}
