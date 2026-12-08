type CloudPlan = Readonly<{
  provider: string;
  storageGb: number;
  yearlyUsd: number;
}>;

const GB = 1000 ** 3;

const CLOUD_PLANS: readonly CloudPlan[] = [
  { provider: "Google One", storageGb: 15, yearlyUsd: 0 },
  { provider: "Google One", storageGb: 100, yearlyUsd: 19.99 },
  { provider: "Google One", storageGb: 2000, yearlyUsd: 99.99 },
  { provider: "iCloud+", storageGb: 5, yearlyUsd: 0 },
  { provider: "iCloud+", storageGb: 50, yearlyUsd: 11.88 },
  { provider: "iCloud+", storageGb: 200, yearlyUsd: 35.88 },
  { provider: "iCloud+", storageGb: 2000, yearlyUsd: 119.88 },
  { provider: "iCloud+", storageGb: 6000, yearlyUsd: 359.88 },
  { provider: "iCloud+", storageGb: 12000, yearlyUsd: 719.88 },
];

export function plansFor(bytes: number, plans: readonly CloudPlan[] = CLOUD_PLANS): CloudPlan[] {
  const gb = bytes / GB;
  const byProvider = new Map<string, CloudPlan>();
  for (const plan of plans) {
    if (plan.storageGb < gb) continue;
    const best = byProvider.get(plan.provider);
    if (!best || plan.storageGb < best.storageGb) byProvider.set(plan.provider, plan);
  }
  return [...byProvider.values()].sort((a, b) => a.yearlyUsd - b.yearlyUsd);
}

export function yearlySaving(bytes: number): number {
  return plansFor(bytes)[0]?.yearlyUsd ?? 0;
}

export function usd(amount: number, locale: string | undefined): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}
