import { cache } from "react";
import { db } from "@/lib/db";

export const readExchangeRates = cache((tripId: string) =>
  db.exchangeRate.findMany({ where: { tripId }, select: { base: true, quote: true, rate: true } }),
);
