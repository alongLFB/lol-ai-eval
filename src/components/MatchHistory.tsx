'use client';

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import type { SummonerProfileData, EnrichedMatchData, EnrichedParticipant, PlayerRankInfo } from '@/lib/riot';
import { cn, isRemakeMatch } from '@/lib/utils';
import { Bot, Trophy, Swords, Target, ChevronDown, Loader2, Users, Download, Crown, ExternalLink } from 'lucide-react';

import * as htmlToImage from 'html-to-image';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslations, useLocale } from 'next-intl';
import { sound } from '@/lib/sound';

// ── Summoner Spell ID → Data Dragon key mapping ──
const SUMMONER_SPELL_MAP: Record<number, string> = {
  1: 'SummonerBoost',       // Cleanse
  3: 'SummonerExhaust',
  4: 'SummonerFlash',
  6: 'SummonerHaste',       // Ghost
  7: 'SummonerHeal',
  11: 'SummonerSmite',
  12: 'SummonerTeleport',
  13: 'SummonerMana',        // Clarity
  14: 'SummonerDot',         // Ignite
  21: 'SummonerBarrier',
  30: 'SummonerPoroRecall',  // ARAM: To the King
  31: 'SummonerPoroThrow',   // ARAM: Poro Toss
  32: 'SummonerSnowball',    // ARAM: Mark
  39: 'SummonerSnowURFSnowball_Mark',
  54: 'Summoner_UltBookPlaceholder',
  55: 'Summoner_UltBookSmitePlaceholder',
  2202: 'SummonerFlash',     // Hexflash placeholder
};

// ── Rune style ID → icon path mapping ──
const RUNE_STYLE_ICONS: Record<number, string> = {
  8000: 'perk-images/Styles/7201_Precision.png',
  8100: 'perk-images/Styles/7200_Domination.png',
  8200: 'perk-images/Styles/7202_Sorcery.png',
  8300: 'perk-images/Styles/7203_Whimsy.png',
  8400: 'perk-images/Styles/7204_Resolve.png',
};

// ── Keystone rune ID → icon path ──
const KEYSTONE_ICONS: Record<number, string> = {
  8005: 'perk-images/Styles/Precision/PressTheAttack/PressTheAttack.png',
  8008: 'perk-images/Styles/Precision/LethalTempo/LethalTempoTemp.png',
  8010: 'perk-images/Styles/Precision/Conqueror/Conqueror.png',
  8021: 'perk-images/Styles/Precision/FleetFootwork/FleetFootwork.png',
  8112: 'perk-images/Styles/Domination/Electrocute/Electrocute.png',
  8124: 'perk-images/Styles/Domination/Predator/Predator.png',
  8128: 'perk-images/Styles/Domination/DarkHarvest/DarkHarvest.png',
  9923: 'perk-images/Styles/Domination/HailOfBlades/HailOfBlades.png',
  8214: 'perk-images/Styles/Sorcery/SummonAery/SummonAery.png',
  8229: 'perk-images/Styles/Sorcery/ArcaneComet/ArcaneComet.png',
  8230: 'perk-images/Styles/Sorcery/PhaseRush/PhaseRush.png',
  8351: 'perk-images/Styles/Inspiration/GlacialAugment/GlacialAugment.png',
  8360: 'perk-images/Styles/Inspiration/UnsealedSpellbook/UnsealedSpellbook.png',
  8369: 'perk-images/Styles/Inspiration/FirstStrike/FirstStrike.png',
  8437: 'perk-images/Styles/Resolve/GraspOfTheUndying/GraspOfTheUndying.png',
  8439: 'perk-images/Styles/Resolve/VeteranAftershock/VeteranAftershock.png',
  8465: 'perk-images/Styles/Resolve/Guardian/Guardian.png',
};

function getItemOrderClasses(index: number, breakpoint: 'md' | 'lg' = 'md') {
  switch (index) {
    case 0: return `order-1 ${breakpoint}:order-1`;
    case 1: return `order-2 ${breakpoint}:order-2`;
    case 2: return `order-3 ${breakpoint}:order-3`;
    case 3: return `order-5 ${breakpoint}:order-4`;
    case 4: return `order-6 ${breakpoint}:order-5`;
    case 5: return `order-7 ${breakpoint}:order-6`;
    default: return '';
  }
}

function getRuneIconUrl(runeId: number, isKeystone: boolean): string {
  if (isKeystone && KEYSTONE_ICONS[runeId]) {
    return `https://ddragon.leagueoflegends.com/cdn/img/${KEYSTONE_ICONS[runeId]}`;
  }
  if (RUNE_STYLE_ICONS[runeId]) {
    return `https://ddragon.leagueoflegends.com/cdn/img/${RUNE_STYLE_ICONS[runeId]}`;
  }
  return `https://ddragon.leagueoflegends.com/cdn/img/perk-images/Styles/7201_Precision.png`;
}

function getSummonerSpellUrl(spellId: number, patch: string): string {
  const key = SUMMONER_SPELL_MAP[spellId] || 'SummonerFlash';
  return `https://ddragon.leagueoflegends.com/cdn/${patch}/img/spell/${key}.png`;
}

type MatchHistoryTranslator = ReturnType<typeof useTranslations<'MatchHistory'>>;

function getChampionIconUrl(championName: string, patch: string): string {
  const normalized = championName === 'FiddleSticks' ? 'Fiddlesticks' : championName;
  return `https://ddragon.leagueoflegends.com/cdn/${patch}/img/champion/${normalized}.png`;
}

function getRelativeTime(timestamp: number, t: MatchHistoryTranslator): string {
  const now = Date.now();
  const diff = now - timestamp;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return t('minutesAgo', { minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('hoursAgo', { hours });
  const days = Math.floor(hours / 24);
  return t('daysAgo', { days });
}

function formatKDA(kills: number, deaths: number, assists: number): string {
  if (deaths === 0) return 'Perfect';
  return ((kills + assists) / deaths).toFixed(2);
}

function calcWinRatePercent(wins: number, losses: number): number {
  const total = wins + losses;
  return total > 0 ? Math.round((wins / total) * 100) : 0;
}

function getQueueStyle(queueId: number) {
  switch (queueId) {
    case 420:
      return 'text-yellow-400 border-yellow-500/40 bg-yellow-500/10';
    case 440:
      return 'text-purple-400 border-purple-500/40 bg-purple-500/10';
    case 450:
      return 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10';
    default:
      return 'text-gray-400 border-gray-500/40 bg-gray-500/10';
  }
}

function getTierColor(tier: string): string {
  switch (tier) {
    case 'IRON': return 'text-gray-400';
    case 'BRONZE': return 'text-amber-700';
    case 'SILVER': return 'text-gray-300';
    case 'GOLD': return 'text-yellow-400';
    case 'PLATINUM': return 'text-teal-400';
    case 'EMERALD': return 'text-emerald-400';
    case 'DIAMOND': return 'text-blue-400';
    case 'MASTER': return 'text-purple-400';
    case 'GRANDMASTER': return 'text-red-400';
    case 'CHALLENGER': return 'text-amber-300';
    default: return 'text-gray-500';
  }
}

function getTierChineseName(tier: string, t: MatchHistoryTranslator): string {
  return t(`tiers.${tier.toUpperCase()}`) || t('tiers.UNRANKED');
}

function getLocalizedAverageRank(averageRank: string, t: MatchHistoryTranslator): string {
  if (!averageRank || averageRank === 'UNRANKED') return t('tiers.UNRANKED');
  const parts = averageRank.split(' ');
  const tier = parts[0].toUpperCase();
  const division = parts.length > 1 ? parts.slice(1).join(' ') : '';
  return `${getTierChineseName(tier, t)} ${division}`.trim();
}

function formatTierShort(tier: string, rank: string): string {
  if (tier === 'UNRANKED') return 'Unranked';
  const tName = tier.charAt(0) + tier.slice(1).toLowerCase();
  if (['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(tier)) return tName;
  return `${tName} ${rank}`;
}

interface MatchRankData {
  ranks: Record<string, PlayerRankInfo>;
  averageRank: string;
  soloAverageRank?: string;
  flexAverageRank?: string;
  loading: boolean;
}

// ── Match Detail Expanded Panel ──
function MatchDetailPanel({
  match, patch, currentPuuid, rankData, server, rankMode = 'flex', onToggleRankMode
}: {
  match: EnrichedMatchData;
  patch: string;
  currentPuuid?: string;
  rankData?: MatchRankData;
  server: string;
  rankMode?: 'solo' | 'flex';
  onToggleRankMode?: (mode: 'solo' | 'flex') => void;
}) {
  const t = useTranslations('MatchHistory');
  const locale = useLocale();
  const blueTeam = match.allParticipants.filter(p => p.teamId === 100);
  const redTeam = match.allParticipants.filter(p => p.teamId === 200);
  const blueWon = blueTeam[0]?.win ?? false;
  const isRemake = isRemakeMatch(match);
  const maxDamage = Math.max(...match.allParticipants.map(p => p.totalDamageDealtToChampions), 1);

  const effectiveAvgRank = rankMode === 'solo'
    ? (rankData?.soloAverageRank || rankData?.averageRank || '')
    : (rankData?.flexAverageRank || rankData?.averageRank || '');

  const renderMobileTeamList = (team: EnrichedParticipant[], teamLabel: string, won: boolean) => (
    <div className="w-full space-y-2">
      {/* Team Header */}
      <div className={cn(
        "flex items-center justify-between px-3 py-1.5 rounded-lg text-xs font-bold",
        isRemake
          ? "bg-slate-800/50 text-slate-300 border border-slate-700/50"
          : won ? "bg-blue-900/30 text-blue-300 border border-blue-800/40" : "bg-red-900/30 text-red-300 border border-red-800/40"
      )}>
        <span className="flex items-center gap-1.5">
          <span className={cn("w-2 h-2 rounded-full", isRemake ? "bg-slate-400" : won ? "bg-blue-400" : "bg-red-400")} />
          {isRemake ? t('remake') : won ? t('victory') : t('defeat')} ({teamLabel})
        </span>
        <span className="text-[10px] font-mono text-gray-400 font-normal">
          {team.reduce((acc, p) => acc + p.kills, 0)} Total Kills
        </span>
      </div>

      {/* Participant Cards (Full width, zero horizontal scroll, pure vertical stacking) */}
      <div className="space-y-1.5">
        {team.map((p, idx) => {
          const isMe = currentPuuid ? p.puuid === currentPuuid : false;
          const pRank = rankData?.ranks[p.puuid];
          let displayTier = pRank?.tier || 'UNRANKED';
          let displayRank = pRank?.rank || '';
          if (rankMode === 'solo' && pRank?.soloTier) {
            displayTier = pRank.soloTier;
            displayRank = pRank.soloRank || '';
          } else if (rankMode === 'flex' && pRank?.flexTier) {
            displayTier = pRank.flexTier;
            displayRank = pRank.flexRank || '';
          }

          const handleOpenPlayer = (e: React.MouseEvent) => {
            e.stopPropagation();
            const name = p.playerName || p.championName;
            const tag = p.playerTag || server;
            const targetId = `${name}#${tag}`;
            const targetUrl = `/${locale}?summoner=${encodeURIComponent(targetId)}&server=${encodeURIComponent(server)}`;
            window.open(targetUrl, '_blank');
          };

          return (
            <div
              key={p.puuid + idx}
              className={cn(
                "p-2.5 rounded-xl border transition-all text-xs",
                isMe
                  ? (won ? "bg-blue-950/40 border-blue-500/50 shadow-[0_0_12px_rgba(59,130,246,0.15)]" : "bg-red-950/40 border-red-500/50 shadow-[0_0_12px_rgba(239,68,68,0.15)]")
                  : "bg-slate-900/70 border-slate-800/80"
              )}
            >
              {/* Row 1: Player info + KDA */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {/* Champion avatar with level */}
                  <div className="relative w-8 h-8 rounded-lg overflow-hidden border border-gray-700 shrink-0">
                    <img
                      crossOrigin="anonymous"
                      loading="lazy"
                      decoding="async"
                      src={getChampionIconUrl(p.championName, patch)}
                      alt={p.championName}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/-1.png';
                      }}
                    />
                    <span className="absolute bottom-0 right-0 text-[8px] bg-black/85 px-0.5 font-bold leading-tight rounded-tl text-slate-200">
                      {p.champLevel}
                    </span>
                  </div>

                  {/* Spells */}
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <img crossOrigin="anonymous" src={getSummonerSpellUrl(p.summoner1Id, patch)} alt="" className="w-3.5 h-3.5 rounded-sm" />
                    <img crossOrigin="anonymous" src={getSummonerSpellUrl(p.summoner2Id, patch)} alt="" className="w-3.5 h-3.5 rounded-sm" />
                  </div>

                  {/* Name & Tier */}
                  <div className="flex flex-col min-w-0 flex-1">
                    <div
                      onClick={handleOpenPlayer}
                      className="flex items-center gap-1 cursor-pointer truncate"
                    >
                      <span className={cn(
                        "font-bold truncate text-[11px]",
                        isMe ? "text-cyan-300" : "text-slate-200 hover:text-cyan-400"
                      )}>
                        {p.playerName || p.championName}
                      </span>
                      {isMe && (
                        <span className="px-1 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[9px] font-mono shrink-0">
                          YOU
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] truncate">
                      {rankData?.loading ? (
                        <span className="text-slate-500">...</span>
                      ) : pRank ? (
                        <span className={cn("font-semibold", getTierColor(displayTier))}>
                          {formatTierShort(displayTier, displayRank)}
                        </span>
                      ) : (
                        <span className="text-slate-600">-</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* KDA & Ratio */}
                <div className="text-right shrink-0">
                  <div className="font-mono font-bold text-slate-100 text-[11px]">
                    {p.kills} <span className="text-slate-500 font-normal">/</span> <span className="text-rose-400">{p.deaths}</span> <span className="text-slate-500 font-normal">/</span> {p.assists}
                  </div>
                  <div className="text-[9px] text-slate-400 font-mono">
                    {formatKDA(p.kills, p.deaths, p.assists)} KDA
                  </div>
                </div>
              </div>

              {/* Row 2: Metrics (Damage bar, CS, Vision) + Full 8 Items */}
              <div className="mt-2 pt-1.5 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-1.5">
                {/* Items: 8 slots (6 items + trinket + 8th slot) */}
                <div className="flex items-center gap-0.5 shrink-0">
                  {p.items.slice(0, 6).map((itemId, i) => (
                    <div key={i} className="w-5.5 h-5.5 rounded-sm overflow-hidden bg-slate-800 border border-slate-700/50 shrink-0">
                      {itemId > 0 ? (
                        <img
                          crossOrigin="anonymous"
                          src={`https://ddragon.leagueoflegends.com/cdn/${patch}/img/item/${itemId}.png`}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : null}
                    </div>
                  ))}
                  {/* Trinket */}
                  <div className="w-5.5 h-5.5 rounded-full overflow-hidden bg-slate-800 border border-slate-700/50 shrink-0 ml-0.5">
                    {(p.items[6] || 0) > 0 ? (
                      <img
                        crossOrigin="anonymous"
                        src={`https://ddragon.leagueoflegends.com/cdn/${patch}/img/item/${p.items[6]}.png`}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : null}
                  </div>
                  {/* 8th Slot */}
                  <div className="w-5.5 h-5.5 rounded-full overflow-hidden bg-slate-800 border border-slate-700/50 shrink-0">
                    {(p.items[7] || 0) > 0 ? (
                      <img
                        crossOrigin="anonymous"
                        src={`https://ddragon.leagueoflegends.com/cdn/${patch}/img/item/${p.items[7]}.png`}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : null}
                  </div>
                </div>

                {/* Damage & CS & Vision stats */}
                <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-300">
                  <div className="flex items-center gap-1">
                    <span>{(p.totalDamageDealtToChampions / 1000).toFixed(1)}k</span>
                    <div className="w-7 h-1 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={cn("h-full rounded-full", won ? "bg-cyan-500" : "bg-rose-500")}
                        style={{ width: `${(p.totalDamageDealtToChampions / maxDamage) * 100}%` }}
                      />
                    </div>
                  </div>
                  <span className="text-slate-600">•</span>
                  <span>{p.cs} CS</span>
                  <span className="text-slate-600">•</span>
                  <span className="text-slate-400">👁 {p.visionScore}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderTeamTable = (team: EnrichedParticipant[], teamLabel: string, won: boolean) => (
    <div className="w-full">
      <div className={cn(
        "flex items-center px-4 py-2 rounded-t-lg text-sm font-bold gap-4",
        isRemake ? "bg-slate-800/60 text-slate-300" : won ? "bg-blue-900/40 text-blue-300" : "bg-red-900/40 text-red-300"
      )}>
        <div className="flex-1 min-w-[175px]">
          <span>{isRemake ? t('remake') : won ? t('victory') : t('defeat')} ({teamLabel})</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-gray-400 font-normal font-mono shrink-0">
          <span className="w-16 text-center shrink-0">KDA</span>
          <span className="w-16 text-center shrink-0">{t('damage')}</span>
          <span className="w-12 text-center shrink-0">CS</span>
          <span className="w-12 text-center shrink-0">{t('vision')}</span>
          <span className="w-[104px] md:w-[210px] text-center font-sans shrink-0">{t('items')}</span>
        </div>
      </div>
      <div className={cn(
        "border-x border-b rounded-b-lg overflow-hidden",
        isRemake ? "border-slate-700/50" : won ? "border-blue-900/30" : "border-red-900/30"
      )}>
        {team.map((p, idx) => {
          const isMe = currentPuuid ? p.puuid === currentPuuid : false;
          const pRank = rankData?.ranks[p.puuid];

          let displayTier = pRank?.tier || 'UNRANKED';
          let displayRank = pRank?.rank || '';
          if (rankMode === 'solo' && pRank?.soloTier) {
            displayTier = pRank.soloTier;
            displayRank = pRank.soloRank || '';
          } else if (rankMode === 'flex' && pRank?.flexTier) {
            displayTier = pRank.flexTier;
            displayRank = pRank.flexRank || '';
          }

          const handleOpenPlayer = (e: React.MouseEvent) => {
            e.stopPropagation();
            const name = p.playerName || p.championName;
            const tag = p.playerTag || server;
            const targetId = `${name}#${tag}`;
            const targetUrl = `/${locale}?summoner=${encodeURIComponent(targetId)}&server=${encodeURIComponent(server)}`;
            window.open(targetUrl, '_blank');
          };

          return (
            <div key={p.puuid + idx} className={cn(
              "flex items-center px-4 py-2.5 transition-colors gap-4",
              isMe ? (won ? "bg-blue-900/25" : "bg-red-900/25") : "bg-gray-900/50",
              idx < team.length - 1 && "border-b border-gray-800/50"
            )}>
              <div className="flex items-center gap-2 flex-1 min-w-[175px]">
                <div className="relative w-8 h-8 rounded-md overflow-hidden border border-gray-700 shrink-0">
                  <img
                    crossOrigin="anonymous"
                    loading="lazy"
                    decoding="async"
                    src={getChampionIconUrl(p.championName, patch)}
                    alt={p.championName}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/-1.png';
                    }}
                  />
                  <span className="absolute bottom-0 right-0 text-[9px] bg-black/80 px-0.5 font-bold leading-tight">{p.champLevel}</span>
                </div>
                <div className="flex flex-col gap-0.5 shrink-0">
                  <img crossOrigin="anonymous" src={getSummonerSpellUrl(p.summoner1Id, patch)} alt="" className="w-4 h-4 rounded-sm" />
                  <img crossOrigin="anonymous" src={getSummonerSpellUrl(p.summoner2Id, patch)} alt="" className="w-4 h-4 rounded-sm" />
                </div>
                <div className="flex flex-col flex-1 min-w-0">
                  <div
                    onClick={handleOpenPlayer}
                    className="flex items-center gap-1 cursor-pointer group/player min-w-0"
                    title={t('openInNewTab')}
                  >
                    <span className={cn(
                      "text-xs truncate group-hover/player:text-blue-400 group-hover/player:underline transition-colors",
                      isMe ? "text-white font-bold" : "text-gray-300 font-medium"
                    )}>
                      {p.playerName || p.championName}
                    </span>
                    <ExternalLink className="w-3 h-3 text-gray-500 opacity-0 group-hover/player:opacity-100 transition-opacity shrink-0" />
                  </div>
                  <div className="h-[14px] flex items-center mt-0.5">
                    {rankData?.loading ? (
                      <Loader2 className="w-2.5 h-2.5 animate-spin text-gray-500" />
                    ) : pRank ? (
                      <span className={cn("text-[10px] font-bold truncate", getTierColor(displayTier))}>
                        {formatTierShort(displayTier, displayRank)}
                      </span>
                    ) : (
                      <span className="text-[10px] text-gray-600">-</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="w-16 text-center shrink-0">
                  <span className="text-xs text-gray-200 font-mono">
                    {p.kills}/{p.deaths}/{p.assists}
                  </span>
                  <div className="text-[10px] text-gray-500 font-mono">{formatKDA(p.kills, p.deaths, p.assists)}</div>
                </div>
                <div className="w-16 shrink-0">
                  <div className="text-xs text-center text-gray-300 font-mono">{(p.totalDamageDealtToChampions / 1000).toFixed(1)}k</div>
                  <div className="w-full h-1 bg-gray-800 rounded-full mt-0.5 overflow-hidden">
                    <div
                      className={cn("h-full rounded-full", won ? "bg-blue-500" : "bg-red-500")}
                      style={{ width: `${(p.totalDamageDealtToChampions / maxDamage) * 100}%` }}
                    />
                  </div>
                </div>
                <div className="w-12 text-center shrink-0">
                  <div className="text-xs text-gray-300 font-mono">{p.cs}</div>
                  <div className="text-[10px] text-gray-500 font-mono">{p.csPerMin}/m</div>
                </div>
                <div className="w-12 text-center text-xs text-gray-400 font-mono shrink-0">
                  {p.visionScore}
                </div>
                <div className="grid grid-cols-4 md:grid-cols-8 gap-0.5 w-[104px] md:w-[210px] justify-items-center shrink-0">
                  {p.items.slice(0, 6).map((itemId, i) => (
                    <div key={i} className={cn("w-6 h-6 rounded-sm overflow-hidden bg-gray-800 border border-gray-700/50 shrink-0", getItemOrderClasses(i, 'md'))}>
                      {itemId > 0 ? (
                        <img
                          crossOrigin="anonymous"
                          src={`https://ddragon.leagueoflegends.com/cdn/${patch}/img/item/${itemId}.png`}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : null}
                    </div>
                  ))}
                  <div className="w-6 h-6 rounded-full overflow-hidden bg-gray-800 border border-gray-700/50 shrink-0 order-4 md:order-7">
                    {(p.items[6] || 0) > 0 ? (
                      <img
                        crossOrigin="anonymous"
                        src={`https://ddragon.leagueoflegends.com/cdn/${patch}/img/item/${p.items[6]}.png`}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="w-6 h-6 rounded-full overflow-hidden bg-gray-800 border border-gray-700/50 shrink-0 order-8 md:order-8">
                    {(p.items[7] || 0) > 0 ? (
                      <img
                        crossOrigin="anonymous"
                        src={`https://ddragon.leagueoflegends.com/cdn/${patch}/img/item/${p.items[7]}.png`}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="px-2 sm:px-4 py-4 space-y-4 bg-gray-950/80">
        {rankData && !rankData.loading && effectiveAvgRank !== 'UNRANKED' && (
          <div className="flex flex-wrap items-center justify-between gap-3 py-2 px-4 rounded-xl bg-gray-900/60 border border-gray-800 max-w-xl mx-auto shadow-md">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-yellow-500" />
              <span className="text-xs text-gray-400 font-medium">{t('averageRank')}:</span>
              <span className="text-xs font-bold text-gray-100">{getLocalizedAverageRank(effectiveAvgRank, t)}</span>
            </div>

            {/* Rank Mode Toggle Pills */}
            <div className="flex items-center gap-1 bg-gray-950 p-1 rounded-lg border border-gray-800 text-[11px]">
              <button
                type="button"
                onClick={() => onToggleRankMode?.('flex')}
                className={cn(
                  "px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer",
                  rankMode === 'flex' ? "bg-purple-600 text-white shadow-sm" : "text-gray-400 hover:text-gray-200 hover:bg-gray-800"
                )}
              >
                {t('showFlexRank')}
              </button>
              <button
                type="button"
                onClick={() => onToggleRankMode?.('solo')}
                className={cn(
                  "px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer",
                  rankMode === 'solo' ? "bg-blue-600 text-white shadow-sm" : "text-gray-400 hover:text-gray-200 hover:bg-gray-800"
                )}
              >
                {t('showSoloRank')}
              </button>
            </div>
          </div>
        )}
        {rankData?.loading && (
          <div className="flex items-center justify-center gap-2 py-1.5 px-4 rounded-lg bg-gray-800/50 border border-gray-700/50 max-w-xs mx-auto">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-400" />
            <span className="text-xs text-gray-400">{t('loadingRanks')}</span>
          </div>
        )}
        {/* Mobile View: 100% width, zero horizontal scrolling, native vertical card list */}
        <div className="block md:hidden space-y-4 select-none">
          {renderMobileTeamList(blueTeam, t('blueTeam'), blueWon)}
          {renderMobileTeamList(redTeam, t('redTeam'), !blueWon)}
        </div>

        {/* Desktop View: Wide multi-column table */}
        <div className="hidden md:block w-full overflow-x-auto select-none pb-2 scrollbar-thin scrollbar-thumb-gray-800 scrollbar-track-transparent">
          <div className="min-w-[650px] space-y-4">
            {renderTeamTable(blueTeam, t('blueTeam'), blueWon)}
            {renderTeamTable(redTeam, t('redTeam'), !blueWon)}
          </div>
        </div>
      </div>
  );
}


// ── Main MatchHistory Component ──
export function MatchHistory({ profile, server }: { profile: SummonerProfileData; server: string }) {
  const t = useTranslations('MatchHistory');
  const locale = useLocale();
  const latestPatch = profile.latestPatch || '16.13.1';
  const [expandedMatch, setExpandedMatch] = useState<string | null>(null);
  const [analyzingMatchId, setAnalyzingMatchId] = useState<string | null>(null);
  const [matchAnalysisResults, setMatchAnalysisResults] = useState<Record<string, string>>({});

  const handleAnalyzeMatch = async (e: React.MouseEvent, match: EnrichedMatchData) => {
    sound.playOracle();
    e.stopPropagation();
    if (expandedMatch !== match.matchId) {
      setExpandedMatch(match.matchId);
    }
    if (matchAnalysisResults[match.matchId] || analyzingMatchId === match.matchId) return;
    setAnalyzingMatchId(match.matchId);
    try {
      const res = await fetch('/api/analyze-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchData: match, locale })
      });
      const data = await res.json();
      if (data.evaluation) {
        setMatchAnalysisResults(prev => ({ ...prev, [match.matchId]: data.evaluation }));
      }
    } catch (error) {
      console.error('Failed to generate AI review:', error);
      setMatchAnalysisResults(prev => ({
        ...prev,
        [match.matchId]: t('aiReviewFailed') || 'Failed to generate review.'
      }));
    } finally {
      setAnalyzingMatchId(null);
    }
  };

  const handleShareReview = useCallback(async (matchId: string) => {
    try {
      const element = document.getElementById(`match-card-${matchId}`);
      if (!element) return;

      const dataUrl = await htmlToImage.toPng(element, {
        backgroundColor: '#0a0a0a',
        style: {
          borderRadius: '0px'
        }
      });

      const link = document.createElement('a');
      link.download = `match-review-${matchId}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error('Failed to generate image', err);
    }
  }, []);

  const [rankCache, setRankCache] = useState<Record<string, MatchRankData>>({});
  const rankCacheRef = useRef<Record<string, MatchRankData>>({});
  useEffect(() => {
    rankCacheRef.current = rankCache;
  }, [rankCache]);

  const [matchRankModes, setMatchRankModes] = useState<Record<string, 'solo' | 'flex'>>({});
  const [showAllTeammates, setShowAllTeammates] = useState(false);

  const [activeTab, setActiveTab] = useState<'ALL' | 'SOLO' | 'FLEX' | 'ARAM'>('ALL');

  // State to manage loaded matches and load-more pagination
  const [matches, setMatches] = useState<EnrichedMatchData[]>(profile.recentMatches);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(profile.recentMatches.length >= 20);

  const profileIdentity = `${profile.puuid || ''}|${profile.gameName}#${profile.tagLine}`;
  const [prevRecentMatches, setPrevRecentMatches] = useState(profile.recentMatches);
  const [prevProfileIdentity, setPrevProfileIdentity] = useState(profileIdentity);

  // Synchronously reset local matches list when summoner changes or Force Refresh completes
  if (profile.recentMatches !== prevRecentMatches) {
    setMatches(profile.recentMatches);
    setHasMore(profile.recentMatches.length >= 20);
    setPrevRecentMatches(profile.recentMatches);
    setExpandedMatch(null);
    if (profileIdentity !== prevProfileIdentity) {
      setPrevProfileIdentity(profileIdentity);
      setActiveTab('ALL');
      setShowAllTeammates(false);
      setMatchAnalysisResults({});
    }
  }

  const currentPuuid = profile.puuid || profile.recentMatches[0]?.allParticipants.find(p =>
    p.playerName.toLowerCase() === profile.gameName.toLowerCase()
  )?.puuid;

  const handleLoadMore = async () => {
    if (isLoadingMore || !currentPuuid) return;
    setIsLoadingMore(true);
    try {
      const res = await fetch('/api/more-matches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          puuid: currentPuuid,
          server,
          start: matches.length,
          count: 20,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const newMatches = data.matches as EnrichedMatchData[];
        if (newMatches && newMatches.length > 0) {
          setMatches((prev) => {
            const existingIds = new Set(prev.map((m) => m.matchId));
            const uniqueNew = newMatches.filter((m) => !existingIds.has(m.matchId));
            return uniqueNew.length > 0 ? [...prev, ...uniqueNew] : prev;
          });
          if (newMatches.length < 20) {
            setHasMore(false);
          }
        } else {
          setHasMore(false);
        }
      } else {
        console.error('Failed to load more matches');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const winStreak = useMemo(() => {
    let streak = 0;
    let broken = false;
    for (const m of matches) {
      if (isRemakeMatch(m)) continue; // Skip remakes
      if (m.win) {
        streak++;
      } else {
        broken = true;
        break;
      }
    }
    if (!broken && typeof profile.winStreak === 'number') {
      return Math.max(streak, profile.winStreak);
    }
    return streak;
  }, [matches, profile.winStreak]);

  const filteredMatches = useMemo(() => {
    return matches.filter(m => {
      if (activeTab === 'SOLO') return m.queueId === 420;
      if (activeTab === 'FLEX') return m.queueId === 440;
      if (activeTab === 'ARAM') return m.queueId === 450;
      return true;
    });
  }, [matches, activeTab]);

  const summaryStats = useMemo(() => {
    const list = filteredMatches.filter(m => !isRemakeMatch(m));
    const totalGames = list.length;
    const remakeCount = filteredMatches.length - totalGames;
    if (totalGames === 0) return null;

    let wins = 0;
    let kills = 0;
    let deaths = 0;
    let assists = 0;
    let totalKpSum = 0;

    const champGroups: Record<string, { wins: number; losses: number; kills: number; deaths: number; assists: number; games: number }> = {};
    const posCounts: Record<string, number> = { TOP: 0, JUNGLE: 0, MIDDLE: 0, BOTTOM: 0, UTILITY: 0 };

    list.forEach(m => {
      if (m.win) wins++;
      kills += m.kills;
      deaths += m.deaths;
      assists += m.assists;
      totalKpSum += m.killParticipation;

      if (!champGroups[m.championName]) {
        champGroups[m.championName] = { wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0, games: 0 };
      }
      const cg = champGroups[m.championName];
      cg.games++;
      if (m.win) cg.wins++;
      else cg.losses++;
      cg.kills += m.kills;
      cg.deaths += m.deaths;
      cg.assists += m.assists;

      if (m.teamPosition && posCounts[m.teamPosition.toUpperCase()] !== undefined) {
        posCounts[m.teamPosition.toUpperCase()]++;
      }
    });

    const winRate = Math.round((wins / totalGames) * 100);
    const avgKills = (kills / totalGames).toFixed(1);
    const avgDeaths = (deaths / totalGames).toFixed(1);
    const avgAssists = (assists / totalGames).toFixed(1);
    const kdaRatio = formatKDA(kills, deaths, assists);
    const avgKp = Math.round((totalKpSum / totalGames) * 100);

    const topChamps = Object.entries(champGroups)
      .map(([name, data]) => ({
        name,
        ...data,
        winRate: Math.round((data.wins / data.games) * 100),
        kda: formatKDA(data.kills, data.deaths, data.assists)
      }))
      .sort((a, b) => b.games - a.games)
      .slice(0, 3);

    return {
      totalGames,
      remakeCount,
      wins,
      losses: totalGames - wins,
      winRate,
      avgKills,
      avgDeaths,
      avgAssists,
      kdaRatio,
      avgKp,
      topChamps,
      posCounts
    };
  }, [filteredMatches]);

  const teammateStats = useMemo(() => {
    const teammates: Record<string, { puuid: string; playerName: string; playerTag: string; summonerLevel: number; lastChampion: string; wins: number; losses: number; games: number }> = {};

    matches.forEach(m => {
      if (isRemakeMatch(m)) return;
      const myParticipant = m.allParticipants.find(p => p.puuid === currentPuuid);
      if (!myParticipant) return;
      const myTeamId = myParticipant.teamId;

      m.allParticipants.forEach(p => {
        if (p.puuid === currentPuuid || p.teamId !== myTeamId) return;

        const key = `${p.playerName}#${p.playerTag}`;
        if (!teammates[key]) {
          teammates[key] = {
            puuid: p.puuid,
            playerName: p.playerName,
            playerTag: p.playerTag,
            summonerLevel: p.summonerLevel,
            lastChampion: p.championName,
            wins: 0,
            losses: 0,
            games: 0
          };
        }

        const tm = teammates[key];
        tm.games++;
        if (m.win) tm.wins++;
        else tm.losses++;
        tm.summonerLevel = Math.max(tm.summonerLevel, p.summonerLevel);
        tm.lastChampion = p.championName;
      });
    });

    return Object.values(teammates)
      .map(tm => ({
        ...tm,
        winRate: Math.round((tm.wins / tm.games) * 100)
      }))
      .filter(tm => tm.games >= 2)
      .sort((a, b) => {
        if (b.games !== a.games) return b.games - a.games;
        return b.winRate - a.winRate;
      });
  }, [matches, currentPuuid]);

  // ── Lazy-load profile icons for teammates ──
  const [teammateIcons, setTeammateIcons] = useState<Record<string, number>>({});

  useEffect(() => {
    if (teammateStats.length === 0) return;

    const puuids = teammateStats.map(tm => tm.puuid).filter(Boolean);
    if (puuids.length === 0) return;

    // Only fetch icons we don't already have
    const missingPuuids = puuids.filter(p => teammateIcons[p] === undefined);
    if (missingPuuids.length === 0) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/summoner-icons', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ puuids: missingPuuids, server }),
        });
        if (res.ok && !cancelled) {
          const data = await res.json();
          const iconMap: Record<string, number> = {};
          (data.icons as { puuid: string; profileIconId: number }[]).forEach(i => {
            iconMap[i.puuid] = i.profileIconId;
          });
          setTeammateIcons(prev => ({ ...prev, ...iconMap }));
        }
      } catch (err) {
        console.warn('Failed to fetch teammate icons:', err);
      }
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teammateStats, server]);

  const displayedTeammates = useMemo(() => {
    return showAllTeammates ? teammateStats.slice(0, 10) : teammateStats.slice(0, 5);
  }, [teammateStats, showAllTeammates]);

  const fetchRanksForMatch = useCallback(async (match: EnrichedMatchData) => {
    const existing = rankCacheRef.current[match.matchId];
    if (existing && !existing.loading) return;

    setRankCache(prev => ({
      ...prev,
      [match.matchId]: { ranks: {}, averageRank: '', soloAverageRank: '', flexAverageRank: '', loading: true },
    }));

    try {
      const puuids = match.allParticipants.map(p => p.puuid);
      const res = await fetch('/api/match-ranks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ puuids, server }),
      });

      if (res.ok) {
        const data = await res.json();
        const ranksMap: Record<string, PlayerRankInfo> = {};
        (data.ranks as PlayerRankInfo[]).forEach(r => {
          ranksMap[r.puuid] = r;
        });
        setRankCache(prev => ({
          ...prev,
          [match.matchId]: {
            ranks: ranksMap,
            averageRank: data.averageRank || '',
            soloAverageRank: data.soloAverageRank || '',
            flexAverageRank: data.flexAverageRank || '',
            loading: false,
          },
        }));
      } else {
        setRankCache(prev => ({
          ...prev,
          [match.matchId]: { ranks: {}, averageRank: '', soloAverageRank: '', flexAverageRank: '', loading: false },
        }));
      }
    } catch {
      setRankCache(prev => ({
        ...prev,
        [match.matchId]: { ranks: {}, averageRank: '', soloAverageRank: '', flexAverageRank: '', loading: false },
      }));
    }
  }, [server]);

  const handleToggleMatch = useCallback((match: EnrichedMatchData) => {
    const isCurrentlyExpanded = expandedMatch === match.matchId;
    if (isCurrentlyExpanded) {
      setExpandedMatch(null);
    } else {
      setExpandedMatch(match.matchId);
      if (!rankCacheRef.current[match.matchId]) {
        fetchRanksForMatch(match);
      }
    }
  }, [expandedMatch, fetchRanksForMatch]);

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700 select-none px-1 sm:px-2">
      {/* Profile Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-gray-900 to-gray-950 border border-gray-800 p-6 flex flex-col md:flex-row items-center gap-6 shadow-2xl">
        <div className="absolute top-0 right-0 p-8 opacity-10">
          <Trophy className="w-32 h-32 text-yellow-500" />
        </div>

        <div className="relative w-24 h-24 rounded-full border-2 border-blue-500 overflow-hidden shrink-0 shadow-[0_0_15px_rgba(59,130,246,0.5)]">
          <img
            crossOrigin="anonymous"
            src={`https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/profileicon/${profile.profileIconId || 1}.png`}
            alt="Profile Icon"
            className="w-full h-full object-cover"
            onError={(e) => {
              (e.target as HTMLImageElement).src = `https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/profileicon/1.png`;
            }}
          />
          <div className="absolute bottom-0 inset-x-0 bg-black/60 text-center text-xs font-bold py-1">
            Lv {profile.summonerLevel}
          </div>
        </div>

        <div className="flex-1 text-center md:text-left z-10">
          <h2 className="flex flex-wrap items-center justify-center md:justify-start gap-3">
            <span className="text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400">
              {profile.gameName} <span className="text-gray-500 text-xl font-normal">#{profile.tagLine}</span>
            </span>
            {winStreak >= 3 && (
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-yellow-500/20 to-orange-500/20 border border-yellow-500/50 shadow-[0_0_15px_rgba(234,179,8,0.2)]" title={`${winStreak} Win Streak`}>
                <Crown className="w-4 h-4 text-yellow-400 animate-pulse" />
                <span className="text-sm font-black text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 to-orange-400">
                  {winStreak} {t('winStreak')}
                </span>
              </div>
            )}
          </h2>
          <div className="mt-2 flex flex-wrap justify-center md:justify-start gap-x-4 gap-y-1.5 text-sm text-gray-400">
            <span className="flex items-center gap-1">
              <Trophy className="w-4 h-4 text-yellow-500" />
              {getTierChineseName(profile.tier, t)} {profile.rank} {profile.leaguePoints > 0 ? `(${profile.leaguePoints} LP)` : ''}
            </span>
            <span className="flex items-center gap-1"><Target className="w-4 h-4 text-blue-400" /> {t('winsLossesShortNoSpace', { wins: profile.wins, losses: profile.losses })}</span>
            <span className="flex items-center gap-1"><Swords className="w-4 h-4 text-red-400" /> {t('winRate')} {profile.winRate}%</span>
          </div>

          {profile.ladderRank && profile.ladderPercent !== 'N/A' && (
            <div className="mt-2 text-xs text-gray-400 font-medium flex items-center justify-center md:justify-start gap-1">
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse mr-1"></span>
              <span>{server.toUpperCase()} | {t('ladderRank')} <span className="text-blue-400 font-bold">{profile.ladderRank}</span> ({profile.ladderPercent} {t('topPercent')})</span>
            </div>
          )}
        </div>
      </div>

      {/* ── Mobile/Tablet Only Rank Cards (below Header, above Tabs) ── */}
      <div className="block xl:hidden bg-gray-900/70 border border-gray-800 rounded-xl p-4 shadow-lg backdrop-blur-sm space-y-4">
        <div className="flex items-center gap-2 border-b border-gray-800 pb-2">
          <Trophy className="w-4 h-4 text-yellow-500" />
          <h4 className="text-sm font-bold text-gray-200">{t('rankedSectionTitle')}</h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Solo Queue Rank Card */}
          <div className="flex items-center gap-3.5 p-3 bg-gray-950/40 rounded-lg border border-gray-800/40 hover:border-gray-700/40 transition-colors">
            <div className="w-12 h-12 bg-blue-900/10 rounded-full flex items-center justify-center border border-blue-500/20 shrink-0">
              <Trophy className={cn("w-6 h-6", getTierColor(profile.tier))} />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-gray-500 font-bold">{t("rankedSolo")}</div>
              <div className="text-sm font-black text-gray-100 flex flex-wrap items-center gap-1">
                <span>{getTierChineseName(profile.tier, t)} {profile.rank}</span>
                {profile.leaguePoints > 0 && <span className="text-[10px] text-gray-400 font-normal">({profile.leaguePoints} LP)</span>}
              </div>
              {profile.tier !== 'UNRANKED' ? (
                <div className="text-[10px] text-gray-400 mt-0.5">
                  {t('winsLosses', { wins: profile.wins, losses: profile.losses, winRate: profile.winRate })}
                </div>
              ) : (
                <div className="text-[10px] text-gray-500 mt-0.5">{t("noRankedSolo")}</div>
              )}
            </div>
          </div>

          {/* Flex Queue Rank Card */}
          <div className="flex items-center gap-3.5 p-3 bg-gray-950/40 rounded-lg border border-gray-800/40 hover:border-gray-700/40 transition-colors">
            <div className="w-12 h-12 bg-purple-900/10 rounded-full flex items-center justify-center border border-purple-500/20 shrink-0">
              <Trophy className={cn("w-6 h-6", getTierColor(profile.flexTier))} />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-gray-500 font-bold">{t('rankedFlex')}</div>
              <div className="text-sm font-black text-gray-100 flex flex-wrap items-center gap-1">
                <span>{getTierChineseName(profile.flexTier, t)} {profile.flexRank}</span>
                {profile.flexLP > 0 && <span className="text-[10px] text-gray-400 font-normal">({profile.flexLP} LP)</span>}
              </div>
              {profile.flexTier !== 'UNRANKED' ? (
                <div className="text-[10px] text-gray-400 mt-0.5">
                  {t('winsLosses', { wins: profile.flexWins, losses: profile.flexLosses, winRate: calcWinRatePercent(profile.flexWins, profile.flexLosses) })}
                </div>
              ) : (
                <div className="text-[10px] text-gray-500 mt-0.5">{t("noRankedFlex")}</div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Game Mode Tab Filters ── */}
      <div className="grid grid-cols-2 sm:flex border-b border-gray-800 gap-1 pb-px">
        {([
          { id: 'ALL', label: t('tabs.ALL') },
          { id: 'SOLO', label: t('tabs.SOLO') },
          { id: 'FLEX', label: t('tabs.FLEX') },
          { id: 'ARAM', label: t('tabs.ARAM') },
        ] as const).map(tab => (
          <button
            key={tab.id}
            onMouseEnter={() => sound.playHover()}
            onClick={() => {
              sound.playClick();
              setActiveTab(tab.id);
              setExpandedMatch(null);
            }}
            className={cn(
              "px-5 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all duration-200 cursor-pointer",
              activeTab === tab.id
                ? "border-blue-500 text-blue-400 bg-blue-500/5"
                : "border-transparent text-gray-400 hover:text-gray-200 hover:bg-gray-800/40"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* OP.GG Layout Grid - Responsive columns at different width levels */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">

        {/* LEFT COLUMN: Sidebar (Rank Cards & Teammates) - Stacks on mobile/tablet below matches */}
        <div className="xl:col-span-4 space-y-4 w-full order-2 xl:order-1">

          {/* Rank Cards (Solo & Flex) */}
          <div className="hidden xl:block bg-gray-900/70 border border-gray-800 rounded-xl p-4 shadow-lg backdrop-blur-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-gray-800 pb-2">
              <Trophy className="w-4 h-4 text-yellow-500" />
              <h4 className="text-sm font-bold text-gray-200">{t('rankedSectionTitle')}</h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
              {/* Solo Queue Rank Card */}
              <div className="flex items-center gap-3.5 p-3 bg-gray-950/40 rounded-lg border border-gray-800/40 hover:border-gray-700/40 transition-colors">
                <div className="w-12 h-12 bg-blue-900/10 rounded-full flex items-center justify-center border border-blue-500/20 shrink-0">
                  <Trophy className={cn("w-6 h-6", getTierColor(profile.tier))} />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] text-gray-500 font-bold">{t("rankedSolo")}</div>
                  <div className="text-sm font-black text-gray-100 flex flex-wrap items-center gap-1">
                    <span>{getTierChineseName(profile.tier, t)} {profile.rank}</span>
                    {profile.leaguePoints > 0 && <span className="text-[10px] text-gray-400 font-normal">({profile.leaguePoints} LP)</span>}
                  </div>
                  {profile.tier !== 'UNRANKED' ? (
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      {t('winsLosses', { wins: profile.wins, losses: profile.losses, winRate: profile.winRate })}
                    </div>
                  ) : (
                    <div className="text-[10px] text-gray-500 mt-0.5">{t("noRankedSolo")}</div>
                  )}
                </div>
              </div>

              {/* Flex Queue Rank Card */}
              <div className="flex items-center gap-3.5 p-3 bg-gray-950/40 rounded-lg border border-gray-800/40 hover:border-gray-700/40 transition-colors">
                <div className="w-12 h-12 bg-purple-900/10 rounded-full flex items-center justify-center border border-purple-500/20 shrink-0">
                  <Trophy className={cn("w-6 h-6", getTierColor(profile.flexTier))} />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] text-gray-500 font-bold">{t('rankedFlex')}</div>
                  <div className="text-sm font-black text-gray-100 flex flex-wrap items-center gap-1">
                    <span>{getTierChineseName(profile.flexTier, t)} {profile.flexRank}</span>
                    {profile.flexLP > 0 && <span className="text-[10px] text-gray-400 font-normal">({profile.flexLP} LP)</span>}
                  </div>
                  {profile.flexTier !== 'UNRANKED' ? (
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      {t('winsLosses', { wins: profile.flexWins, losses: profile.flexLosses, winRate: calcWinRatePercent(profile.flexWins, profile.flexLosses) })}
                    </div>
                  ) : (
                    <div className="text-[10px] text-gray-500 mt-0.5">{t("noRankedFlex")}</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Teammates Sidebar Card */}
          <div className="bg-gray-900/70 border border-gray-800 rounded-xl p-4 shadow-lg backdrop-blur-sm space-y-4 w-full">
            <div className="flex items-center justify-between border-b border-gray-800 pb-2">
              <h4 className="text-sm font-bold text-gray-200 flex items-center gap-2">
                <Users className="w-4 h-4 text-purple-400" />
                {t('frequentTeammates')}
              </h4>
              <span className="text-[10px] text-gray-500 font-bold">{t('teammatesCount', { count: teammateStats.length })}</span>
            </div>

            <div className="divide-y divide-gray-800/40 max-h-[480px] overflow-y-auto pr-1">
              {displayedTeammates.map((tm) => (
                <div key={`${tm.playerName}#${tm.playerTag}`} className="flex items-center justify-between py-2.5">

                  {/* Left: Player Profile Avatar (Circle) & Player Name / Level Info */}
                  <div className="flex items-center gap-2.5 min-w-0 w-[50%]">
                    <div className="relative w-8 h-8 rounded-full overflow-hidden bg-gray-800 border border-gray-700/60 shrink-0">
                      <img
                        crossOrigin="anonymous"
                        src={
                          teammateIcons[tm.puuid]
                            ? `https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/profileicon/${teammateIcons[tm.puuid]}.png`
                            : `https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/profileicon/1.png`
                        }
                        alt={tm.playerName}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = `https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/profileicon/1.png`;
                        }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div
                        onClick={() => window.open(`/${locale}?summoner=${encodeURIComponent(tm.playerName + '#' + tm.playerTag)}&server=${server}`, '_blank')}
                        className="text-xs font-bold text-gray-200 truncate max-w-[110px] sm:max-w-[130px] cursor-pointer hover:text-blue-400 hover:underline transition-colors flex items-center gap-1 group/tm"
                        title={t('openInNewTab')}
                      >
                        <span className="truncate">{tm.playerName}</span>
                        <span className="text-[9px] text-gray-500 font-normal shrink-0">#{tm.playerTag}</span>
                        <ExternalLink className="w-2.5 h-2.5 text-gray-500 opacity-0 group-hover/tm:opacity-100 transition-opacity shrink-0" />
                      </div>
                      <div className="text-[9px] text-gray-500 mt-0.5">{t('level')} {tm.summonerLevel}</div>
                    </div>

                  </div>

                  {/* Middle: Wins / Losses & Total Games (Left-aligned relative to column) */}
                  <div className="w-[30%] shrink-0 text-left pl-3">
                    <div className="text-xs font-medium text-gray-300">
                      <span className="text-blue-400 font-bold">{tm.wins}W</span>
                      <span className="text-gray-600 px-0.5"> / </span>
                      <span className="text-red-400 font-bold">{tm.losses}{t('loss')}</span>
                    </div>
                    <div className="text-[9px] text-gray-500 mt-0.5">{t('totalGames', { count: tm.games })}</div>
                  </div>

                  {/* Right: Win Rate Percentage (Right-aligned text, no background badge) */}
                  <div className="w-[20%] shrink-0 text-right font-mono text-xs font-bold">
                    <span className={cn(
                      tm.winRate >= 70 ? "text-red-400" :
                        tm.winRate >= 50 ? "text-gray-200" :
                          "text-gray-400"
                    )}>
                      {tm.winRate}%
                    </span>
                  </div>

                </div>
              ))}

              {teammateStats.length === 0 && (
                <div className="text-xs text-gray-500 text-center py-8">
                  {t('noFrequentTeammates')}
                </div>
              )}
            </div>

            {teammateStats.length > 5 && (
              <button
                onClick={() => setShowAllTeammates(!showAllTeammates)}
                className="w-full text-center text-xs font-bold py-2 bg-gray-800/40 hover:bg-gray-800/80 border border-gray-800/50 rounded-lg text-purple-400 hover:text-purple-300 transition-colors flex items-center justify-center gap-1 mt-2"
              >
                <span>{showAllTeammates ? t('collapseTeammates') : t('expandTeammates')}</span>
                <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", showAllTeammates && "rotate-180")} />
              </button>
            )}
          </div>

        </div>

        {/* RIGHT COLUMN: Matches Summary & List - Stacks at the top on mobile/tablet */}
        <div className="xl:col-span-8 space-y-4 w-full min-w-0 order-1 xl:order-2">

          {/* Recent Matches Summary Bar */}
          {summaryStats ? (
            <div className="bg-gray-900/70 border border-gray-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 shadow-lg backdrop-blur-sm">

              {/* Donut Chart */}
              <div className="flex items-center gap-4 justify-center sm:justify-start">
                <div className="relative w-16 h-16 shrink-0">
                  <svg className="w-full h-full transform -rotate-90 drop-shadow-[0_0_8px_rgba(59,130,246,0.5)]" viewBox="0 0 36 36">
                    <path
                      className="text-red-600/20"
                      strokeWidth="3.5"
                      stroke="currentColor"
                      fill="none"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    />
                    <path
                      className="text-blue-500"
                      strokeDasharray={`${summaryStats.winRate}, 100`}
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      stroke="currentColor"
                      fill="none"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-sm font-black text-gray-100">{summaryStats.winRate}%</span>
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs text-gray-400 font-bold">{t('matchCountLong', { count: summaryStats.totalGames })}</span>
                    {summaryStats.remakeCount > 0 && (
                      <span className="text-[10px] text-slate-400 bg-slate-800/80 border border-slate-700/60 px-1.5 py-0.5 rounded font-medium">
                        {t('remakeCount', { count: summaryStats.remakeCount })}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-gray-300 mt-0.5 whitespace-nowrap">
                    <span className="text-blue-400 font-bold">{summaryStats.wins}{t("win")}</span> / <span className="text-red-400 font-bold">{summaryStats.losses}{t("loss")}</span>
                  </div>
                </div>
              </div>

              {/* KDA Summary */}
              <div className="flex flex-col items-center sm:items-start justify-center">
                <div className="text-sm font-semibold text-gray-300 tracking-wide font-mono">
                  {summaryStats.avgKills} / <span className="text-red-400">{summaryStats.avgDeaths}</span> / {summaryStats.avgAssists}
                </div>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-lg font-black text-gray-100 font-mono">{summaryStats.kdaRatio}:1</span>
                  <span className="text-[9px] text-gray-400 ml-1">KDA</span>
                </div>
                <div className="text-[10px] text-red-400/80 font-bold mt-0.5">
                  {t('killParticipation', { rate: summaryStats.avgKp })}
                </div>
              </div>

              {/* Top 3 Played Champions */}
              <div className="flex flex-col gap-1.5 justify-center">
                <div className="text-[10px] text-gray-400 font-bold border-b border-gray-800 pb-1">{t('recentChampions')}</div>
                <div className="space-y-1.5">
                  {summaryStats.topChamps.map((c) => (
                    <div key={c.name} className="flex items-center justify-between text-[11px] gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <img
                          crossOrigin="anonymous"
                          loading="lazy"
                          decoding="async"
                          src={getChampionIconUrl(c.name, latestPatch)}
                          alt={c.name}
                          className="w-4.5 h-4.5 rounded object-cover shrink-0"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/-1.png';
                          }}
                        />
                        <span className={cn(
                          "font-bold shrink-0",
                          c.winRate >= 70 ? "text-red-400" : c.winRate >= 50 ? "text-gray-200" : "text-gray-400"
                        )}>
                          {c.winRate}%
                        </span>
                        <span className="text-gray-500 font-normal truncate text-[9px] sm:inline hidden">({t('winsLossesShortNoSpace', { wins: c.wins, losses: c.losses })})</span>
                      </div>
                      <span className="text-gray-400 font-mono text-[10px] font-semibold shrink-0">{c.kda} KDA</span>
                    </div>
                  ))}
                  {summaryStats.topChamps.length === 0 && (
                    <div className="text-xs text-gray-500 text-center py-2">{t("noRecentChampions")}</div>
                  )}
                </div>
              </div>

              {/* Preferred Roles Chart */}
              <div className="flex flex-col gap-1.5 justify-center items-center sm:items-start">
                <div className="text-[10px] text-gray-400 font-bold border-b border-gray-800 pb-1 w-full text-center sm:text-left">{t('preferredPositions')}</div>
                <div className="flex items-end justify-center sm:justify-start gap-2 h-10 w-full">
                  {Object.entries({
                    TOP: t('positions.TOP'), JUNGLE: t('positions.JUNGLE'), MIDDLE: t('positions.MIDDLE'), BOTTOM: t('positions.BOTTOM'), UTILITY: t('positions.UTILITY')
                  }).map(([roleKey, label]) => {
                    const count = summaryStats.posCounts[roleKey] || 0;
                    const percent = summaryStats.totalGames > 0 ? (count / summaryStats.totalGames) * 100 : 0;
                    return (
                      <div key={roleKey} className="flex flex-col items-center group relative cursor-help flex-1 max-w-[32px]">
                        <div className="w-2 sm:w-3 h-8 bg-gray-800 rounded-sm relative overflow-hidden flex items-end">
                          <div
                            className="w-full bg-blue-500 rounded-sm transition-all duration-500"
                            style={{ height: `${percent}%` }}
                          />
                        </div>
                        <span className="text-[8px] text-gray-500 mt-1 font-bold">{label}</span>
                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 px-1.5 py-0.5 bg-gray-950 border border-gray-800 text-[8px] text-gray-200 rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-20 shadow-xl">
                          {t('matchCount', { count })} ({Math.round(percent)}%)
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          ) : (
            <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-8 text-center text-gray-500 text-sm">
              {t('noMatchesFound')}
            </div>
          )}

          {/* Matches List */}
          <div className="space-y-2">
            {filteredMatches.map((match) => {
              const isExpanded = expandedMatch === match.matchId;
              const kda = formatKDA(match.kills, match.deaths, match.assists);
              const kpPercent = Math.round(match.killParticipation * 100);
              const matchRankData = rankCache[match.matchId];
              const isRemake = isRemakeMatch(match);

              return (
                <div
                  id={`match-card-${match.matchId}`}
                  key={match.matchId}
                  className={cn(
                    "rounded-xl border overflow-hidden transition-all duration-200 relative",
                    isRemake
                      ? "bg-slate-900/50 border-slate-700/50 shadow-[inset_4px_0_0_rgba(148,163,184,0.5)]"
                      : match.win
                        ? "bg-blue-950/20 border-blue-900/40 shadow-[inset_4px_0_0_rgba(59,130,246,0.6)]"
                        : "bg-red-950/20 border-red-900/40 shadow-[inset_4px_0_0_rgba(239,68,68,0.6)]"
                  )}
                >
                  {/* ──────────────────────────────────────────────────────── */}
                  {/* 1. DESKTOP ONLY COLLAPSED CARD (sm and up)              */}
                  {/* ──────────────────────────────────────────────────────── */}
                  <div
                    className={cn(
                      "hidden md:flex items-stretch min-h-[96px] cursor-pointer hover:bg-gray-900/10 transition-all duration-150 select-none",
                    )}
                    onClick={() => handleToggleMatch(match)}
                  >
                    {/* Left Border color bar */}
                    <div className={cn(
                      "w-1.5 shrink-0",
                      isRemake ? "bg-slate-500" : match.win ? "bg-blue-500" : "bg-red-500"
                    )} />

                    <div className="flex flex-1 items-center justify-between gap-2.5 lg:gap-3 py-3 pl-3.5 lg:pl-4 pr-2.5 lg:pr-3 overflow-hidden min-h-[96px]">
                      <div className="flex items-center gap-2.5 lg:gap-4 min-w-0">
                        {/* 1. Game mode + outcome */}
                        <div className="flex flex-col items-start gap-0.5 w-[90px] lg:w-[100px] shrink-0">
                          <span className={cn(
                            "text-xs font-bold leading-tight",
                            getQueueStyle(match.queueId)
                          )}>
                            {match.queueId === 420 ? t('queues.RANKED_SOLO_5x5') : match.queueId === 440 ? t('queues.RANKED_FLEX_SR') : match.queueId === 450 ? t('queues.ARAM') : match.queueId === 1700 || match.queueId === 1710 ? t('queues.CHERRY') : match.queueId === 400 || match.queueId === 430 ? t('queues.NORMAL') : t('queues.UNKNOWN')}
                          </span>
                          <span className="text-[10px] text-gray-500 mb-0.5">
                            {getRelativeTime(match.gameCreation, t)}
                          </span>
                          <div className="w-6 h-px bg-gray-700 my-0.5"></div>
                          <span className={cn(
                            "text-xs font-bold mt-0.5",
                            isRemake ? "text-slate-400" : match.win ? "text-blue-400" : "text-red-400"
                          )}>
                            {isRemake ? t('remake') : match.win ? t('victory') : t('defeat')}
                          </span>
                          <div className="text-[10px] text-gray-500 leading-none mt-0.5">
                            {t('timeFormat', { minutes: Math.floor(match.gameDuration / 60), seconds: (match.gameDuration % 60).toString().padStart(2, '0') })}
                          </div>
                        </div>

                        {/* 2. Champion + Spells + Runes */}
                        <div className="flex items-center gap-1 w-[94px] lg:w-[100px] shrink-0">
                          <div className="relative w-11 h-11 rounded-full overflow-hidden border border-gray-700 shrink-0">
                            <img
                              crossOrigin="anonymous"
                              loading="lazy"
                              decoding="async"
                              src={getChampionIconUrl(match.championName, latestPatch)}
                              alt={match.championName}
                              className="w-full h-full object-cover transform scale-110"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/-1.png';
                              }}
                            />
                            <span className="absolute bottom-0 right-0 text-[9px] bg-gray-900 text-gray-200 w-4 h-4 flex items-center justify-center rounded-full font-bold border border-gray-700 scale-90 origin-bottom-right">
                              {match.champLevel}
                            </span>
                          </div>
                          <div className="flex flex-col gap-0.5 ml-0.5 shrink-0">
                            <img crossOrigin="anonymous" loading="lazy" decoding="async" src={getSummonerSpellUrl(match.summoner1Id, latestPatch)} alt="" className="w-5 h-5 rounded-sm" />
                            <img crossOrigin="anonymous" loading="lazy" decoding="async" src={getSummonerSpellUrl(match.summoner2Id, latestPatch)} alt="" className="w-5 h-5 rounded-sm" />
                          </div>
                          <div className="flex flex-col gap-0.5 shrink-0">
                            <img
                              crossOrigin="anonymous"
                              loading="lazy"
                              decoding="async"
                              src={getRuneIconUrl(match.primaryRuneId, true)}
                              alt=""
                              className="w-5 h-5 rounded-full bg-gray-900 border border-gray-800"
                            />
                            <img
                              crossOrigin="anonymous"
                              loading="lazy"
                              decoding="async"
                              src={getRuneIconUrl(match.subStyleId, false)}
                              alt=""
                              className="w-5 h-5 rounded-full bg-gray-900 border border-gray-800 p-0.5 opacity-80"
                            />
                          </div>
                        </div>

                        {/* 3. KDA block */}
                        <div className="flex flex-col items-start w-[98px] lg:w-[110px] shrink-0">
                          <span className="text-gray-100 font-bold text-sm tracking-normal font-mono truncate w-full">
                            {match.kills} <span className="text-gray-500 font-normal mx-0.5">/</span> <span className="text-red-400">{match.deaths}</span> <span className="text-gray-500 font-normal mx-0.5">/</span> {match.assists}
                          </span>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className={cn(
                              "text-[10px] font-medium font-mono",
                              kda === 'Perfect' ? 'text-yellow-400' :
                                parseFloat(kda) >= 5 ? 'text-orange-400' :
                                  parseFloat(kda) >= 3 ? 'text-green-400' : 'text-gray-400'
                            )}>
                              {kda}:1 KDA
                            </span>
                          </div>
                        </div>

                        {/* 4. Stats: P/Kill, CS */}
                        <div className="flex flex-col items-start justify-center w-[90px] lg:w-[100px] border-l border-gray-800/60 pl-2.5 lg:pl-3 shrink-0">
                          <span className="text-[10px] text-gray-400 truncate w-full">
                            P/Kill <span className="text-gray-200 font-bold">{kpPercent}%</span>
                          </span>
                          <span className="text-[10px] text-gray-400 mt-0.5 truncate w-full">
                            CS {match.cs} ({match.csPerMin})
                          </span>
                        </div>
                      </div>

                      {/* 5. Items row & Badges (flex-1 flex overflow-hidden) */}
                      <div className="flex items-center justify-end gap-3 shrink-0 min-w-0 flex-1 pl-2">
                        {/* Items */}
                        <div className="grid grid-cols-4 lg:grid-cols-8 gap-0.5 w-[104px] lg:w-[210px] shrink-0 justify-items-center">
                          {match.items.slice(0, 6).map((itemId, i) => (
                            <div key={i} className={cn(
                              "w-6 h-6 rounded overflow-hidden shrink-0",
                              itemId > 0 ? "bg-gray-800" : "bg-slate-800/40 border border-slate-700/40",
                              getItemOrderClasses(i, 'lg')
                            )}>
                              {itemId > 0 ? (
                                <img
                                  crossOrigin="anonymous"
                                  src={`https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/item/${itemId}.png`}
                                  alt=""
                                  className="w-full h-full object-cover"
                                />
                              ) : null}
                            </div>
                          ))}
                          <div className={cn(
                            "w-6 h-6 rounded-full overflow-hidden shrink-0 order-4 lg:order-7",
                            (match.items[6] || 0) > 0 ? "bg-gray-800" : "bg-slate-800/40 border border-slate-700/40"
                          )}>
                            {(match.items[6] || 0) > 0 ? (
                              <img
                                crossOrigin="anonymous"
                                src={`https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/item/${match.items[6]}.png`}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            ) : null}
                          </div>
                          <div className={cn(
                            "w-6 h-6 rounded-full overflow-hidden shrink-0 order-8 lg:order-8",
                            (match.items[7] || 0) > 0 ? "bg-gray-800" : "bg-slate-800/40 border border-slate-700/40"
                          )}>
                            {(match.items[7] || 0) > 0 ? (
                              <img
                                crossOrigin="anonymous"
                                src={`https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/item/${match.items[7]}.png`}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            ) : null}
                          </div>
                        </div>

                        {/* Badges Flowing Right */}
                        <div className="flex flex-1 flex-wrap items-center content-center gap-1 py-1 h-full">
                          {match.multikill && (
                            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-red-500 text-white leading-none shadow-sm shrink-0 whitespace-nowrap flex items-center h-4.5">
                              {match.multikill === 'Penta Kill' ? t('multikills.Penta Kill') : match.multikill === 'Quadra Kill' ? t('multikills.Quadra Kill') : match.multikill === 'Triple Kill' ? t('multikills.Triple Kill') : match.multikill === 'Double Kill' ? t('multikills.Double Kill') : match.multikill}
                            </span>
                          )}
                          {match.isMVP && (
                            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-yellow-600 text-white leading-none shadow-sm shrink-0 whitespace-nowrap flex items-center h-4.5">
                              MVP
                            </span>
                          )}
                        </div>
                      </div>

                    </div>

                    {/* 6. Arrow button right fixed */}
                    <div className="w-[40px] flex flex-col items-center justify-center shrink-0 pr-1 gap-1.5">
                      <button
                        onClick={(e) => handleAnalyzeMatch(e, match)}
                        disabled={analyzingMatchId === match.matchId}
                        className="w-7 h-7 flex items-center justify-center rounded-md border border-purple-500/30 bg-purple-500/10 text-purple-400 hover:bg-purple-500/20 transition-colors cursor-pointer disabled:opacity-50"
                        title={t('aiAnalyzeMatch')}
                      >
                        <Bot className={cn("w-4 h-4", analyzingMatchId === match.matchId && "animate-pulse")} />
                      </button>
                      <div className={cn(
                        "w-7 h-7 flex items-center justify-center rounded-md border transition-colors",
                        isRemake
                          ? "border-slate-600/40 bg-slate-700/20 text-slate-400 hover:bg-slate-700/30"
                          : match.win
                            ? "border-blue-500/30 bg-blue-500/10 text-blue-400 hover:bg-blue-500/20"
                            : "border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20"
                      )}>
                        <ChevronDown className={cn(
                          "w-4 h-4 transition-transform duration-250",
                          isExpanded && "rotate-180"
                        )} />
                      </div>
                    </div>
                  </div>

                  {/* ──────────────────────────────────────────────────────── */}
                  {/* 2. MOBILE ONLY NATIVE-LIKE MATCH CARD (below sm)        */}
                  {/* ──────────────────────────────────────────────────────── */}
                  <div
                    className="flex md:hidden flex-col cursor-pointer select-none"
                    onClick={() => handleToggleMatch(match)}
                  >
                    {/* Top Bar (OPGG style) */}
                    <div className={cn(
                      "flex items-center justify-between px-3 py-1.5 border-b",
                      isRemake
                        ? "bg-slate-800/40 border-slate-700/40"
                        : match.win
                          ? "bg-blue-900/20 border-blue-900/30"
                          : "bg-red-900/20 border-red-900/30"
                    )}>
                      <div className="flex items-center gap-2">
                        <span className={cn(
                          "text-xs font-bold",
                          isRemake ? "text-slate-400" : match.win ? "text-blue-400" : "text-red-400"
                        )}>
                          {isRemake ? t('remake') : match.win ? t('victory') : t('defeat')}
                        </span>
                        <span className="text-[10px] text-gray-400 font-medium">
                          {t('timeFormat', { minutes: Math.floor(match.gameDuration / 60), seconds: (match.gameDuration % 60).toString().padStart(2, '0') })}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-gray-400 font-medium">
                          {match.queueId === 420 ? t('queues.RANKED_SOLO_5x5') : match.queueId === 440 ? t('queues.RANKED_FLEX_SR') : match.queueId === 450 ? t('queues.ARAM') : match.queueId === 1700 || match.queueId === 1710 ? t('queues.CHERRY') : match.queueId === 400 || match.queueId === 430 ? t('queues.NORMAL') : t('queues.UNKNOWN')}
                        </span>
                        <span className="text-[10px] text-gray-500">
                          {getRelativeTime(match.gameCreation, t)}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={(e) => handleAnalyzeMatch(e, match)}
                            disabled={analyzingMatchId === match.matchId}
                            className="w-6 h-6 flex items-center justify-center rounded border border-purple-500/30 bg-purple-500/10 text-purple-400"
                            title={t('aiAnalyzeMatch')}
                          >
                            <Bot className={cn("w-3.5 h-3.5", analyzingMatchId === match.matchId && "animate-pulse")} />
                          </button>
                          <div className={cn(
                            "w-6 h-6 flex items-center justify-center rounded border",
                            isRemake
                              ? "border-slate-600/40 bg-slate-700/20 text-slate-400"
                              : match.win
                                ? "border-blue-500/30 bg-blue-500/10 text-blue-400"
                                : "border-red-500/30 bg-red-500/10 text-red-400"
                          )}>
                            <ChevronDown className={cn(
                              "w-3.5 h-3.5 transition-transform duration-250",
                              isExpanded && "rotate-180"
                            )} />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Mobile Content Grid */}
                    <div className="flex flex-col px-3 py-2 gap-2">
                      <div className="flex items-center justify-between">
                        {/* Avatar block */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="relative w-12 h-12 rounded-full overflow-hidden border border-gray-700 shrink-0">
                            <img
                              crossOrigin="anonymous"
                              loading="lazy"
                              decoding="async"
                              src={getChampionIconUrl(match.championName, latestPatch)}
                              alt={match.championName}
                              className="w-full h-full object-cover transform scale-110"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/-1.png';
                              }}
                            />
                            <span className="absolute bottom-0 right-0 text-[9px] bg-gray-900 text-gray-200 w-4.5 h-4.5 flex items-center justify-center rounded-full font-bold border border-gray-700 origin-bottom-right">
                              {match.champLevel}
                            </span>
                          </div>
                          <div className="flex flex-col gap-0.5 shrink-0">
                            <img crossOrigin="anonymous" src={getSummonerSpellUrl(match.summoner1Id, latestPatch)} alt="" className="w-5 h-5 rounded-sm" />
                            <img crossOrigin="anonymous" src={getSummonerSpellUrl(match.summoner2Id, latestPatch)} alt="" className="w-5 h-5 rounded-sm" />
                          </div>
                          <div className="flex flex-col gap-0.5 shrink-0">
                            <img crossOrigin="anonymous" src={getRuneIconUrl(match.primaryRuneId, true)} alt="" className="w-5 h-5 rounded-full bg-gray-900 border border-gray-800" />
                            <img crossOrigin="anonymous" src={getRuneIconUrl(match.subStyleId, false)} alt="" className="w-5 h-5 rounded-full bg-gray-900 border border-gray-800 p-0.5 opacity-80" />
                          </div>
                        </div>

                        {/* KDA & Stats block combined */}
                        <div className="flex flex-col items-end text-right justify-center shrink-0">
                          <span className="text-gray-100 font-bold text-[13px] tracking-wider font-mono">
                            {match.kills} <span className="text-gray-500 font-normal">/</span> <span className="text-red-400">{match.deaths}</span> <span className="text-gray-500 font-normal">/</span> {match.assists}
                          </span>
                          <span className={cn(
                            "text-[10px] font-medium font-mono mt-0.5",
                            kda === 'Perfect' ? 'text-yellow-400' :
                              parseFloat(kda) >= 5 ? 'text-orange-400' :
                                parseFloat(kda) >= 3 ? 'text-green-400' : 'text-gray-400'
                          )}>
                            {kda}:1 KDA
                          </span>
                          <span className="text-[10px] text-gray-400 mt-0.5">
                            KP {kpPercent}% • CS {match.cs}
                          </span>
                        </div>
                      </div>

                      {/* Items & Badges */}
                      <div className="flex items-center justify-between mt-1">
                        <div className="flex items-center gap-0.5 shrink-0">
                          {[0, 1, 2, 3, 4, 5].map((i) => (
                            <div key={i} className={cn(
                              "w-6 h-6 sm:w-6.5 sm:h-6.5 rounded overflow-hidden shrink-0",
                              (match.items[i] || 0) > 0 ? "bg-slate-800" : "bg-slate-800/40 border border-slate-700/40"
                            )}>
                              {(match.items[i] || 0) > 0 ? (
                                <img crossOrigin="anonymous" src={`https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/item/${match.items[i]}.png`} alt="" className="w-full h-full object-cover" />
                              ) : null}
                            </div>
                          ))}
                          <div className={cn(
                            "w-6 h-6 sm:w-6.5 sm:h-6.5 rounded-full overflow-hidden ml-0.5 shrink-0",
                            (match.items[6] || 0) > 0 ? "bg-slate-800" : "bg-slate-800/40 border border-slate-700/40"
                          )}>
                            {(match.items[6] || 0) > 0 ? (
                              <img crossOrigin="anonymous" src={`https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/item/${match.items[6]}.png`} alt="" className="w-full h-full object-cover" />
                            ) : null}
                          </div>
                          <div className={cn(
                            "w-6 h-6 sm:w-6.5 sm:h-6.5 rounded-full overflow-hidden shrink-0",
                            (match.items[7] || 0) > 0 ? "bg-slate-800" : "bg-slate-800/40 border border-slate-700/40"
                          )}>
                            {(match.items[7] || 0) > 0 ? (
                              <img crossOrigin="anonymous" src={`https://ddragon.leagueoflegends.com/cdn/${latestPatch}/img/item/${match.items[7]}.png`} alt="" className="w-full h-full object-cover" />
                            ) : null}
                          </div>
                        </div>

                        <div className="flex flex-col gap-1 items-end shrink-0 ml-2">
                          {match.multikill && (
                            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-red-500 text-white leading-none shadow-sm whitespace-nowrap">
                              {match.multikill === 'Penta Kill' ? t('multikills.Penta Kill') : match.multikill === 'Quadra Kill' ? t('multikills.Quadra Kill') : match.multikill === 'Triple Kill' ? t('multikills.Triple Kill') : match.multikill === 'Double Kill' ? t('multikills.Double Kill') : match.multikill}
                            </span>
                          )}
                          {match.isMVP && (
                            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-yellow-600 text-white leading-none shadow-sm whitespace-nowrap">
                              MVP
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  {/* Expanded Detail Panel */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        key={`detail-${match.matchId}`}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25, ease: 'easeInOut' }}
                        className="overflow-hidden border-t border-gray-800"
                      >
                        <div className="flex flex-col">
                          {/* AI Analysis Block */}
                          {(analyzingMatchId === match.matchId || matchAnalysisResults[match.matchId]) && (
                            <div className="p-4 bg-gradient-to-r from-purple-900/20 via-purple-900/5 to-transparent border-b border-gray-800/60">
                              <div className="flex items-start gap-3">
                                <div className="p-2 bg-purple-500/10 border border-purple-500/30 rounded-lg shrink-0 mt-0.5 shadow-[0_0_15px_rgba(168,85,247,0.15)]">
                                  <Bot className={cn("w-5 h-5 text-purple-400", analyzingMatchId === match.matchId && "animate-pulse")} />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between mb-1.5">
                                    <h4 className="text-sm font-bold text-purple-300 flex items-center gap-2">
                                      {t('aiReviewTitle')}
                                      {analyzingMatchId === match.matchId && (
                                        <Loader2 className="w-3.5 h-3.5 text-purple-400 animate-spin" />
                                      )}
                                    </h4>
                                    {!(analyzingMatchId === match.matchId) && matchAnalysisResults[match.matchId] && (
                                      <button
                                        onClick={() => handleShareReview(match.matchId)}
                                        className="flex items-center gap-1.5 px-2 py-1 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 rounded text-xs transition-colors cursor-pointer"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                        <span>{t('shareReview')}</span>
                                      </button>
                                    )}
                                  </div>
                                  {analyzingMatchId === match.matchId ? (
                                    <p className="text-sm text-purple-300/70 animate-pulse">{t('analyzingMatch')}</p>
                                  ) : (
                                    <p className="text-[13px] text-gray-200 leading-relaxed whitespace-pre-wrap">{matchAnalysisResults[match.matchId]}</p>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                          <MatchDetailPanel
                            match={match}
                            patch={latestPatch}
                            currentPuuid={currentPuuid}
                            rankData={matchRankData}
                            server={server}
                            rankMode={matchRankModes[match.matchId] || (match.queueId === 440 ? 'flex' : 'solo')}
                            onToggleRankMode={(mode) => setMatchRankModes(prev => ({ ...prev, [match.matchId]: mode }))}
                          />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}

            {/* Load More Matches Button */}
            {hasMore && (
              <button
                onClick={handleLoadMore}
                disabled={isLoadingMore}
                className="w-full text-center text-xs sm:text-sm font-black py-3 bg-gray-900/60 hover:bg-gray-800/80 border border-gray-800/60 rounded-xl text-blue-400 hover:text-blue-300 transition-all flex items-center justify-center gap-2 mt-3 cursor-pointer shadow-md disabled:opacity-50"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('loadingMoreMatches')}</span>
                  </>
                ) : (
                  <span>{t('loadMoreMatches')}</span>
                )}
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
