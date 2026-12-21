import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export const CURRENCIES = [
  { code: "XOF", label: "Franc CFA", symbol: "F CFA" },
  { code: "EUR", label: "Euro", symbol: "€" },
  { code: "USD", label: "Dollar américain", symbol: "$" },
  { code: "NGN", label: "Naira", symbol: "₦" },
  { code: "GHS", label: "Cedi", symbol: "GH₵" },
  { code: "GBP", label: "Livre sterling", symbol: "£" }
] as const;

export type CurrencyCode = typeof CURRENCIES[number]["code"];
type RateSource = "live" | "cache" | "reference";
type Rates = Record<CurrencyCode, number>;

const STORAGE_CURRENCY = "rocy_devise";
const STORAGE_RATES = "rocy_taux";
const MAX_RATE_AGE = 36 * 60 * 60 * 1000;
const REFERENCE_RATES: Rates = { XOF: 1, EUR: 0.0015, USD: 0.0017, NGN: 2.55, GHS: 0.021, GBP: 0.0013 };

function validRates(value: unknown): value is Rates {
  if (!value || typeof value !== "object") return false;
  const rates = value as Record<string, unknown>;
  return rates.XOF === 1 && ["EUR", "USD", "NGN", "GHS", "GBP"].every((code) => {
    const rate = Number(rates[code]);
    return Number.isFinite(rate) && rate > 0;
  });
}

function validCurrency(value: string | null): value is CurrencyCode {
  return CURRENCIES.some((item) => item.code === value);
}

interface CurrencyContextValue {
  currency: CurrencyCode;
  rates: Rates;
  rateSource: RateSource;
  rateDate: string | null;
  setCurrency: (value: CurrencyCode) => Promise<void>;
  formatAmount: (amountXof: number | string | null | undefined, locale?: string) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<CurrencyCode>("XOF");
  const [rates, setRates] = useState<Rates>(REFERENCE_RATES);
  const [rateSource, setRateSource] = useState<RateSource>("reference");
  const [rateDate, setRateDate] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadRates() {
      try {
        const stored = await AsyncStorage.multiGet([STORAGE_CURRENCY, STORAGE_RATES]);
        if (!active) return;
        const savedCurrency = stored.find(([key]) => key === STORAGE_CURRENCY)?.[1] ?? null;
        const savedRates = stored.find(([key]) => key === STORAGE_RATES)?.[1] ?? null;
        if (validCurrency(savedCurrency)) setCurrencyState(savedCurrency);

        let cachedRates: Rates | null = null;
        let cachedUpdatedAt = 0;
        if (savedRates) {
          try {
            const parsed = JSON.parse(savedRates) as { rates?: unknown; updatedAt?: number };
            const updatedAt = Number(parsed.updatedAt);
            const age = Date.now() - updatedAt;
            if (validRates(parsed.rates) && Number.isFinite(updatedAt) && age >= -5 * 60 * 1000 && age <= MAX_RATE_AGE) {
              cachedRates = parsed.rates;
              cachedUpdatedAt = updatedAt;
              setRates(parsed.rates);
              setRateSource("cache");
              setRateDate(new Date(updatedAt).toLocaleString("fr-FR"));
            }
          } catch {
            cachedRates = null;
          }
        }

        try {
          const response = await fetch("https://open.er-api.com/v6/latest/XOF");
          if (!response.ok) throw new Error("Taux indisponibles");
          const data = await response.json() as { result?: string; base_code?: string; time_last_update_unix?: number; rates?: Record<string, number> };
          const updatedAt = Number(data.time_last_update_unix) * 1000;
          const age = Date.now() - updatedAt;
          const liveRates: Rates = {
            XOF: 1,
            EUR: Number(data.rates?.EUR),
            USD: Number(data.rates?.USD),
            NGN: Number(data.rates?.NGN),
            GHS: Number(data.rates?.GHS),
            GBP: Number(data.rates?.GBP)
          };
          if (data.result !== "success" || data.base_code !== "XOF" || !Number.isFinite(updatedAt) || age < -5 * 60 * 1000 || age > MAX_RATE_AGE || !validRates(liveRates)) {
            throw new Error("Taux invalides ou trop anciens");
          }
          if (!active) return;
          setRates(liveRates);
          setRateSource("live");
          setRateDate(new Date(updatedAt).toLocaleString("fr-FR"));
          await AsyncStorage.setItem(STORAGE_RATES, JSON.stringify({ rates: liveRates, updatedAt, savedAt: Date.now() }));
        } catch {
          if (!active) return;
          if (cachedRates && Date.now() - cachedUpdatedAt <= MAX_RATE_AGE) {
            setRates(cachedRates);
            setRateSource("cache");
          } else {
            setRates(REFERENCE_RATES);
            setRateSource("reference");
            setRateDate(null);
          }
        }
      } catch {
        if (active) {
          setRates(REFERENCE_RATES);
          setRateSource("reference");
        }
      }
    }
    void loadRates();
    return () => { active = false; };
  }, []);

  const setCurrency = useCallback(async (value: CurrencyCode) => {
    setCurrencyState(value);
    try { await AsyncStorage.setItem(STORAGE_CURRENCY, value); } catch { /* preference remains in memory */ }
  }, []);

  const formatAmount = useCallback((amountXof: number | string | null | undefined, locale = "fr-FR") => {
    const amount = Number(amountXof ?? 0);
    if (!Number.isFinite(amount)) return "—";
    const converted = amount * (rates[currency] || 1);
    const symbol = CURRENCIES.find((item) => item.code === currency)?.symbol ?? "F CFA";
    if (currency === "XOF") return Math.round(converted).toLocaleString(locale) + " " + symbol;
    return converted.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + symbol;
  }, [currency, rates]);

  const value = useMemo(() => ({ currency, rates, rateSource, rateDate, setCurrency, formatAmount }), [currency, rates, rateSource, rateDate, setCurrency, formatAmount]);
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error("useCurrency doit être utilisé dans CurrencyProvider.");
  return context;
}
