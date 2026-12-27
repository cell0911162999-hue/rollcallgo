/** 花種與階段的識別碼。獨立成檔，簽到頁讀取裝置紀錄時不必載入整個花園 */
export const FLOWER_IDS = ['sunflower', 'tulip', 'daisy', 'lavender', 'cosmos', 'hydrangea', 'forget_me_not', 'poppy'] as const
export const STAGE_IDS = ['seed', 'sprout', 'seedling', 'growing', 'bud', 'opening', 'bloom'] as const
export type FlowerId = (typeof FLOWER_IDS)[number]
export type StageId = (typeof STAGE_IDS)[number]
