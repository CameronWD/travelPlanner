export const TRIP_CARD = { width: 300, wideWidth: 600, height: 280, mobileWidth: 220, mobileHeight: 250 } as const;

export const TRIP_CARD_SIZE = {
  standard: "h-[250px] w-[220px] md:h-[280px] md:w-[300px]",
  hero: "h-[250px] w-[300px] md:h-[280px] md:w-[600px]",
  desktopStandard: "h-[280px] w-[300px]",
  rowHeightMd: "md:h-[280px]",
} as const;
