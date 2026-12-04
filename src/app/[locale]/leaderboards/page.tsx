'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { LeaderboardItem, LeaderboardStats } from '@/lib/riot';
import { LeaderboardPodium } from '@/components/LeaderboardPodium';
import { sound } from '@/lib/sound';
import {
  Trophy,
  Crown,
  RefreshCw,
  Search,
  ExternalLink,
  Clock,
  Loader2,
  ShieldAlert,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';

const SERVERS = [
  { id: 'EUW', label: 'EUW' },
  { id: 'KR', label: 'KR' },
  { id: 'NA', label: 'NA' },
  { id: 'ME', label: 'ME' },
  { id: 'TW', label: 'TW' },
];

const TIERS = [
  { id: 'all', labelKey: 'all' },
  { id: 'challenger', labelKey: 'challenger' },
  { id: 'grandmaster', labelKey: 'grandmaster' },
  { id: 'master', labelKey: 'master' },
  { id: 'diamond', labelKey: 'diamond' },
  { id: 'emerald', labelKey: 'emerald' },
  { id: 'platinum', labelKey: 'platinum' },
  { id: 'gold', labelKey: 'gold' },
  { id: 'silver', labelKey: 'silver' },
  { id: 'bronze', labelKey: 'bronze' },
  { id: 'iron', labelKey: 'iron' },
];

export default function LeaderboardsPage() {
  const t = useTranslations('Leaderboards');
  const locale = useLocale();
  const router = useRouter();

  const [currentServer, setCurrentServer] = useState('EUW');
  const [currentTier, setCurrentTier] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [entries, setEntries] = useState<LeaderboardItem[]>([]);
  const [stats, setStats] = useState<LeaderboardStats | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const forceNextRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const force = forceNextRef.current;
    forceNextRef.current = false;

    const fetchPage = async () => {
      try {
        const url = `/api/leaderboard?server=${currentServer}&tier=${currentTier}&page=${currentPage}${force ? '&force=true' : ''}`;
        const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || 'Failed to load leaderboard data');
        }

        setEntries(data.entries || []);
        if (data.stats) {
          setStats((prevStats) => {
            if (!prevStats) return data.stats;
            return {
              ...prevStats,
              totalServerSummoners: data.stats.totalServerSummoners || prevStats.totalServerSummoners,
              challengerCutoffLP: data.stats.challengerCutoffLP > 0 ? data.stats.challengerCutoffLP : prevStats.challengerCutoffLP,
              challengerCount: data.stats.challengerCount > 0 ? data.stats.challengerCount : prevStats.challengerCount,
              challengerLPDiff:
                data.stats.challengerCutoffLP > 0 ? data.stats.challengerLPDiff : prevStats.challengerLPDiff,
              grandmasterCutoffLP:
                data.stats.grandmasterCutoffLP > 0 ? data.stats.grandmasterCutoffLP : prevStats.grandmasterCutoffLP,
              grandmasterCount:
                data.stats.grandmasterCount > 0 ? data.stats.grandmasterCount : prevStats.grandmasterCount,
              grandmasterLPDiff:
                data.stats.grandmasterCutoffLP > 0 ? data.stats.grandmasterLPDiff : prevStats.grandmasterLPDiff,
            };
          });
        }
        setLastUpdated(data.lastUpdated || null);
        setError(null);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Failed to load leaderboard:', err);
        setError(err instanceof Error ? err.message : 'Error loading leaderboard data');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    };

    fetchPage();

    return () => controller.abort();
  }, [currentServer, currentTier, currentPage, refreshNonce]);

  const handleServerChange = (server: string) => {
    sound.playClick();
    setIsLoading(true);
    setError(null);
    setCurrentServer(server);
    setCurrentPage(1);
    setSearchQuery('');
    setStats(null);
  };

  const handleTierChange = (tier: string) => {
    sound.playClick();
    setIsLoading(true);
    setError(null);
    setCurrentTier(tier);
    setCurrentPage(1);
    setSearchQuery('');
  };

  const handlePageChange = (newPage: number) => {
    sound.playClick();
    if (newPage < 1 || newPage > 10 || newPage === currentPage) return;
    setIsLoading(true);
    setError(null);
    setCurrentPage(newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleForceRefresh = useCallback(() => {
    if (isRefreshing || isLoading) return;
    sound.playClick();
    forceNextRef.current = true;
    setIsRefreshing(true);
    setError(null);
    setRefreshNonce((n) => n + 1);
  }, [isRefreshing, isLoading]);

  const handleViewSummoner = (gameName: string, tagLine: string) => {
    sound.playClick();
    const formatTag = tagLine ? tagLine.replace(/^#/, '') : currentServer;
    const formattedId = `${encodeURIComponent(gameName)}-${encodeURIComponent(formatTag)}`;
    router.push(`/${locale}?summoner=${formattedId}&server=${currentServer}`);
  };

  const filteredEntries = entries
    .filter((item) => {
      if (!searchQuery.trim()) return true;
      const query = searchQuery.toLowerCase();
      return (
        item.gameName.toLowerCase().includes(query) ||
        item.tagLine.toLowerCase().includes(query) ||
        item.rank.toString().includes(query)
      );
    })
    .slice(0, 20);

  const formatTierDisplay = (tierStr: string) => {
    if (!tierStr) return '';
    const parts = tierStr.trim().split(' ');
    const mainTierKey = parts[0].toLowerCase();
    const division = parts.slice(1).join(' ');

    let translated = parts[0];
    try {
      translated = t(`tiers.${mainTierKey}`);
    } catch {
      // fallback
    }

    const isApexTier = ['master', 'grandmaster', 'challenger'].includes(mainTierKey);
    if (isApexTier || !division) {
      return translated;
    }

    return `${translated} ${division}`;
  };

  const formattedLastUpdated = lastUpdated
    ? new Date(lastUpdated).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const totalSummoners = stats?.totalServerSummoners || 3081926;
  const pageSize = 20;
  const startRank = (currentPage - 1) * pageSize + 1;
  const endRank = currentPage * pageSize;

  return (
    <div className="min-h-screen text-slate-100 py-6 sm:py-8 px-3 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Info Banner */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center text-xs text-slate-400 gap-2 border-b border-slate-800/60 pb-3">
          <div>
            {t('serverSummonersInfo', { total: totalSummoners.toLocaleString() })}
          </div>
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto">
            {formattedLastUpdated ? (
              <span className="inline-flex items-center gap-1.5 text-slate-400 font-mono">
                <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>{t('cacheStatus', { time: formattedLastUpdated })}</span>
              </span>
            ) : (
              <span>{t('notice')}</span>
            )}
            <button
              onClick={handleForceRefresh}
              disabled={isRefreshing || isLoading}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-all text-xs border border-slate-700/50 cursor-pointer disabled:opacity-50"
              title={t('refresh')}
            >
              <RefreshCw className={`w-3.5 h-3.5 text-blue-400 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? t('updating') : t('refresh')}</span>
            </button>
          </div>
        </div>

        {/* Control Bar */}
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center bg-slate-900/80 p-3.5 sm:p-3 rounded-2xl border border-slate-800 shadow-xl backdrop-blur-md">
          {/* Dropdowns Grid on Mobile */}
          <div className="grid grid-cols-2 gap-2 w-full lg:w-auto shrink-0">
            <div className="relative">
              <select
                value={currentServer}
                onChange={(e) => handleServerChange(e.target.value)}
                className="w-full appearance-none bg-slate-800/90 text-slate-100 text-xs sm:text-sm font-bold pl-3 pr-8 py-2.5 rounded-xl border border-slate-700/80 hover:border-slate-600 focus:outline-none focus:border-blue-500 transition-all cursor-pointer"
              >
                {SERVERS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>

            <div className="relative">
              <select
                value={currentTier}
                onChange={(e) => handleTierChange(e.target.value)}
                className="w-full appearance-none bg-slate-800/90 text-slate-100 text-xs sm:text-sm font-bold pl-3 pr-8 py-2.5 rounded-xl border border-slate-700/80 hover:border-slate-600 focus:outline-none focus:border-blue-500 transition-all cursor-pointer truncate"
              >
                {TIERS.map((tItem) => (
                  <option key={tItem.id} value={tItem.id}>
                    {t(`tiers.${tItem.labelKey}`)}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {/* Apex Summary Pill */}
          <div className="flex-1 flex flex-wrap items-center gap-3 sm:gap-5 px-3.5 py-2 rounded-xl bg-slate-950/60 border border-slate-800 text-xs font-medium min-w-0">
            {/* Challenger */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold text-[11px]">
                <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{t('tiers.challenger')}</span>
              </span>
              <span className="font-mono font-bold text-slate-100 text-xs sm:text-sm">
                {stats?.challengerCutoffLP ? `${stats.challengerCutoffLP.toLocaleString()} LP` : '-- LP'}
              </span>
              {stats?.challengerCutoffLP ? (() => {
                const diff = stats.challengerLPDiff ?? 0;
                const isPositive = diff >= 0;
                return (
                  <div className="relative group flex items-center">
                    <span
                      className={`px-1.5 py-0.5 rounded ${
                        isPositive
                          ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                          : 'bg-rose-500/15 border border-rose-500/30 text-rose-400'
                      } text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer transition-all`}
                    >
                      {isPositive ? `▲ ${diff}` : `▼ ${Math.abs(diff)}`}
                    </span>
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:flex flex-col items-center z-50 pointer-events-none">
                      <div className="bg-slate-900 text-slate-200 text-[11px] font-medium px-2.5 py-1 rounded-lg border border-slate-700 shadow-xl whitespace-nowrap">
                        {t('lpChangeTooltip', { tier: t('tiers.challenger') })}
                      </div>
                      <div className="w-2 h-2 -mt-1 rotate-45 bg-slate-900 border-r border-b border-slate-700" />
                    </div>
                  </div>
                );
              })() : null}
              {stats?.challengerCount ? (
                <span className="text-slate-400 text-xs">
                  {t('summonersCount', { count: stats.challengerCount.toLocaleString() })}
                </span>
              ) : null}
            </div>

            <span className="text-slate-800 hidden sm:inline">|</span>

            {/* Grandmaster */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 font-bold text-[11px]">
                <Crown className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>{t('tiers.grandmaster')}</span>
              </span>
              <span className="font-mono font-bold text-slate-100 text-xs sm:text-sm">
                {stats?.grandmasterCutoffLP ? `${stats.grandmasterCutoffLP.toLocaleString()} LP` : '-- LP'}
              </span>
              {stats?.grandmasterCutoffLP ? (() => {
                const diff = stats.grandmasterLPDiff ?? 0;
                const isPositive = diff >= 0;
                return (
                  <div className="relative group flex items-center">
                    <span
                      className={`px-1.5 py-0.5 rounded ${
                        isPositive
                          ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                          : 'bg-rose-500/15 border border-rose-500/30 text-rose-400'
                      } text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer transition-all`}
                    >
                      {isPositive ? `▲ ${diff}` : `▼ ${Math.abs(diff)}`}
                    </span>
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:flex flex-col items-center z-50 pointer-events-none">
                      <div className="bg-slate-900 text-slate-200 text-[11px] font-medium px-2.5 py-1 rounded-lg border border-slate-700 shadow-xl whitespace-nowrap">
                        {t('lpChangeTooltip', { tier: t('tiers.grandmaster') })}
                      </div>
                      <div className="w-2 h-2 -mt-1 rotate-45 bg-slate-900 border-r border-b border-slate-700" />
                    </div>
                  </div>
                );
              })() : null}
              {stats?.grandmasterCount ? (
                <span className="text-slate-400 text-xs">
                  {t('summonersCount', { count: stats.grandmasterCount.toLocaleString() })}
                </span>
              ) : null}
            </div>
          </div>

          {/* Player Search Input */}
          <div className="relative w-full lg:w-64 xl:w-72 flex items-center shrink-0">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('searchPlaceholder', { server: currentServer })}
              className="w-full bg-slate-950 text-slate-200 text-xs sm:text-sm pl-9 pr-9 py-2.5 sm:py-2 rounded-xl border border-slate-800 focus:outline-none focus:border-blue-500 transition-all placeholder:text-slate-500"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-all cursor-pointer"
                title={t('clearSearch')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Loading state */}
        {isLoading && (
          <div className="py-24 flex flex-col items-center justify-center space-y-4">
            <Loader2 className="w-10 h-10 text-blue-500 animate-spin" />
            <p className="text-slate-400 text-sm font-medium">
              {t('loadingData', { server: currentServer, tier: t(`tiers.${currentTier}`), page: currentPage })}
            </p>
          </div>
        )}

        {/* Error state */}
        {error && !isLoading && (
          <div className="p-8 rounded-2xl bg-red-950/30 border border-red-800/50 text-center space-y-4">
            <ShieldAlert className="w-10 h-10 text-red-400 mx-auto" />
            <p className="text-red-300 text-sm">{error}</p>
            <button
              onClick={handleForceRefresh}
              className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold rounded-xl transition-all cursor-pointer"
            >
              {t('retry')}
            </button>
          </div>
        )}

        {/* Leaderboard Data */}
        {!isLoading && !error && (
          <div className="space-y-6">
            {/* Top 3 Apex Podium Showcase (Page 1) */}
            {currentPage === 1 && !searchQuery.trim() && entries.length >= 3 && (
              <LeaderboardPodium
                items={entries.slice(0, 3)}
                onSelect={handleViewSummoner}
                formatTierDisplay={formatTierDisplay}
              />
            )}

            {/* Desktop Table View (md+) */}
            <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/40 shadow-2xl backdrop-blur-md">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-950/90 text-slate-400 uppercase tracking-wider text-[11px] border-b border-slate-800">
                    <tr>
                      <th className="py-4 px-4 text-center w-20 whitespace-nowrap">{t('columns.rank')}</th>
                      <th className="py-4 px-4">{t('columns.summoner')}</th>
                      <th className="py-4 px-4 text-center whitespace-nowrap">{t('columns.tier')}</th>
                      <th className="py-4 px-4 text-right whitespace-nowrap">{t('columns.lp')}</th>
                      <th className="py-4 px-4 text-center whitespace-nowrap">{t('columns.winsLosses')}</th>
                      <th className="py-4 px-4 whitespace-nowrap">{t('columns.winRate')}</th>
                      <th className="py-4 px-4 whitespace-nowrap">{t('columns.status')}</th>
                      <th className="py-4 px-4 text-center w-32 whitespace-nowrap">{t('columns.action')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-16 text-center text-slate-500">
                          {t('empty')}
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((item) => {
                        const winRateVal = parseFloat(item.winRate);
                        return (
                          <tr
                            key={`${item.rank}-${item.puuid}`}
                            onClick={() => handleViewSummoner(item.gameName, item.tagLine)}
                            className="hover:bg-slate-800/40 transition-colors group cursor-pointer"
                            onMouseEnter={() => sound.playHover()}
                          >
                            {/* Rank */}
                            <td className="py-3.5 px-4 text-center font-black whitespace-nowrap">
                              {item.rank === 1 && (
                                <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-br from-amber-300 to-yellow-600 text-slate-950 font-black shadow-lg shadow-amber-500/30">
                                  1
                                </span>
                              )}
                              {item.rank === 2 && (
                                <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-br from-slate-300 to-slate-500 text-slate-950 font-black shadow-md">
                                  2
                                </span>
                              )}
                              {item.rank === 3 && (
                                <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-br from-amber-700 to-amber-900 text-amber-100 font-black shadow-md">
                                  3
                                </span>
                              )}
                              {item.rank > 3 && (
                                <span className="text-slate-400 font-mono text-sm">#{item.rank}</span>
                              )}
                            </td>

                            {/* Summoner ID (left-aligned under header) */}
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700/80 flex items-center justify-center font-bold text-slate-300 text-xs shrink-0">
                                  {item.gameName.charAt(0).toUpperCase()}
                                </div>
                                <div className="font-bold text-slate-100 group-hover:text-blue-400 transition-colors flex items-baseline gap-1.5 min-w-0">
                                  <span className="truncate">{item.gameName}</span>
                                  <span className="text-slate-500 text-xs font-normal shrink-0">#{item.tagLine}</span>
                                </div>
                              </div>
                            </td>

                            {/* Tier Badge */}
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                                  item.tier.startsWith('CHALLENGER')
                                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                                    : item.tier.startsWith('GRANDMASTER')
                                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                                      : item.tier.startsWith('MASTER')
                                        ? 'bg-purple-500/10 border-purple-500/30 text-purple-300'
                                        : 'bg-slate-800 border-slate-700 text-slate-300'
                                }`}
                              >
                                {formatTierDisplay(item.tier)}
                              </span>
                            </td>

                            {/* LP */}
                            <td className="py-3.5 px-4 text-right font-mono font-bold text-amber-400 whitespace-nowrap">
                              {item.leaguePoints.toLocaleString()} <span className="text-xs text-amber-500/80">LP</span>
                            </td>

                            {/* W / L */}
                            <td className="py-3.5 px-4 text-center font-mono text-xs whitespace-nowrap">
                              <span className="text-emerald-400 font-semibold">{item.wins}{t('winShort')}</span>
                              <span className="text-slate-600 mx-1">/</span>
                              <span className="text-rose-400 font-semibold">{item.losses}{t('lossShort')}</span>
                            </td>

                            {/* Win Rate Progress */}
                            <td className="py-3.5 px-4">
                              <div className="w-28 space-y-1">
                                <div className="flex justify-between text-xs font-semibold">
                                  <span className={winRateVal >= 60 ? 'text-amber-400' : 'text-slate-300'}>
                                    {item.winRate}%
                                  </span>
                                </div>
                                <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800">
                                  <div
                                    className={`h-full rounded-full ${
                                      winRateVal >= 60
                                        ? 'bg-gradient-to-r from-amber-400 to-emerald-400'
                                        : 'bg-gradient-to-r from-blue-500 to-indigo-500'
                                    }`}
                                    style={{ width: `${Math.min(winRateVal, 100)}%` }}
                                  />
                                </div>
                              </div>
                            </td>

                            {/* Status Badges */}
                            <td className="py-3.5 px-4">
                              <div className="flex flex-wrap gap-1">
                                {item.hotStreak && (
                                  <span className="px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[10px] font-medium whitespace-nowrap">
                                    {t('statusLabels.hotStreak')}
                                  </span>
                                )}
                                {item.veteran && (
                                  <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-medium whitespace-nowrap">
                                    {t('statusLabels.veteran')}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Action Button */}
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleViewSummoner(item.gameName, item.tagLine);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white transition-all text-xs font-medium border border-slate-700/50 cursor-pointer shadow-sm"
                              >
                                <span>{t('viewProfile')}</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Responsive Cards View (< md) */}
            <div className="md:hidden space-y-3">
              {filteredEntries.length === 0 ? (
                <div className="p-8 text-center text-slate-500 bg-slate-900/40 rounded-2xl border border-slate-800">
                  {t('empty')}
                </div>
              ) : (
                filteredEntries.map((item) => {
                  const winRateVal = parseFloat(item.winRate);
                  return (
                    <div
                      key={`${item.rank}-${item.puuid}`}
                      onClick={() => handleViewSummoner(item.gameName, item.tagLine)}
                      className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3 backdrop-blur-sm cursor-pointer active:scale-[0.99] transition-transform"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono font-black text-amber-400 text-sm shrink-0">
                            #{item.rank}
                          </span>
                          <div className="font-bold text-slate-100 text-sm truncate flex items-center gap-1">
                            <span className="truncate">{item.gameName}</span>
                            <span className="text-slate-500 text-xs shrink-0">#{item.tagLine}</span>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                            item.tier.startsWith('CHALLENGER')
                              ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                              : item.tier.startsWith('GRANDMASTER')
                                ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                                : item.tier.startsWith('MASTER')
                                  ? 'bg-purple-500/10 border-purple-500/30 text-purple-300'
                                  : 'bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                        >
                          {formatTierDisplay(item.tier)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs">
                        <div>
                          <span className="text-slate-400 block text-[10px] uppercase">{t('columns.lp')}</span>
                          <span className="font-mono font-bold text-amber-400 text-sm">
                            {item.leaguePoints.toLocaleString()} LP
                          </span>
                        </div>
                        <div>
                          <div className="flex justify-between items-center text-[10px]">
                            <span className="text-slate-400 uppercase">{t('columns.winRate')}</span>
                            <span className="text-emerald-400 font-semibold">
                              {item.wins}{t('winShort')} / {item.losses}{t('lossShort')}
                            </span>
                          </div>
                          <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden mt-1 border border-slate-800">
                            <div
                              className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full"
                              style={{ width: `${Math.min(winRateVal, 100)}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <div className="flex gap-1.5">
                          {item.hotStreak && (
                            <span className="px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[10px] font-medium">
                              {t('statusLabels.hotStreak')}
                            </span>
                          )}
                          {item.veteran && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-medium">
                              {t('statusLabels.veteran')}
                            </span>
                          )}
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleViewSummoner(item.gameName, item.tagLine);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-all flex items-center gap-1 shadow-md shadow-blue-500/20 cursor-pointer"
                        >
                          <span>{t('viewProfile')}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-4 px-2 border-t border-slate-800/80 text-xs text-slate-400">
              <div className="text-center sm:text-left">
                {t('paginationSummary', { start: startRank, end: endRank, total: totalSummoners.toLocaleString() })}
              </div>

              {/* Desktop pagination buttons */}
              <div className="hidden md:flex items-center gap-1.5">
                <button
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1 || isLoading}
                  className="p-2 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => (
                  <button
                    key={p}
                    onClick={() => handlePageChange(p)}
                    className={`w-8 h-8 rounded-lg font-bold transition-all cursor-pointer ${
                      currentPage === p
                        ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border border-slate-800'
                    }`}
                  >
                    {p}
                  </button>
                ))}

                <button
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === 10 || isLoading}
                  className="p-2 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 transition-all cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Mobile pagination controls */}
              <div className="flex md:hidden items-center justify-between w-full gap-2">
                <button
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1 || isLoading}
                  className="flex-1 py-2 px-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800 disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{t('prevPage')}</span>
                </button>
                <span className="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl font-mono font-bold text-xs text-blue-400 shrink-0">
                  {currentPage} / 10
                </span>
                <button
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === 10 || isLoading}
                  className="flex-1 py-2 px-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800 disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span>{t('nextPage')}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
