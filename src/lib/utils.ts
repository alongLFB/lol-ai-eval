import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function isRemakeMatch(match: { isRemake?: boolean; gameDuration: number }): boolean {
  return Boolean(match.isRemake) || match.gameDuration < 270;
}
