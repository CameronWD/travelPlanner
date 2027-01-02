export const SHARE_PAGES = ["share", "journey", "snacks", "wrapped"] as const;
export type SharePage = (typeof SHARE_PAGES)[number];

export const SHARE_DEVICES = ["phone", "tablet", "computer"] as const;
export type ShareDevice = (typeof SHARE_DEVICES)[number];

export const SHARE_VISIT_MAX_BODY_BYTES = 1024;
