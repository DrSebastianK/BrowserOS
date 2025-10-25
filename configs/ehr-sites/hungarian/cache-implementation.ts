/**
 * Lightning-Fast Caching System for Hungarian EHR Sites
 *
 * This module provides multi-layer caching to achieve sub-200ms response times
 * for common dental clinic queries about treatments, patients, and dental charts.
 */

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number;
  accessCount: number;
  lastAccess: number;
  hash?: string;
}

export interface CacheMetrics {
  hits: number;
  misses: number;
  evictions: number;
  averageResponseTime: number;
  cacheSize: number;
}

export interface QueryResult {
  data: any;
  source: 'cache' | 'dom' | 'api';
  responseTime: number;
  cached: boolean;
}

// ============================================================================
// MULTI-LAYER CACHE
// ============================================================================

export class HungarianEHRCache {
  private memoryCache: Map<string, CacheEntry<any>>;
  private persistentCache: Map<string, CacheEntry<any>>;
  private metrics: CacheMetrics;
  private maxMemorySize: number;
  private maxPersistentSize: number;

  constructor(
    maxMemorySize: number = 100,
    maxPersistentSize: number = 1000
  ) {
    this.memoryCache = new Map();
    this.persistentCache = new Map();
    this.maxMemorySize = maxMemorySize;
    this.maxPersistentSize = maxPersistentSize;
    this.metrics = {
      hits: 0,
      misses: 0,
      evictions: 0,
      averageResponseTime: 0,
      cacheSize: 0
    };

    // Load persistent cache from Chrome storage
    this.loadPersistentCache();
  }

  /**
   * Generate cache key from query parameters
   */
  private generateKey(
    queryType: string,
    params: Record<string, any>
  ): string {
    const sortedParams = Object.keys(params)
      .sort()
      .map(key => `${key}:${params[key]}`)
      .join('|');
    return `${queryType}:${sortedParams}`;
  }

  /**
   * Generate hash for data integrity checking
   */
  private generateHash(data: any): string {
    return JSON.stringify(data).split('').reduce((a, b) => {
      a = ((a << 5) - a) + b.charCodeAt(0);
      return a & a;
    }, 0).toString(36);
  }

  /**
   * Get data from cache (memory first, then persistent)
   */
  public async get<T>(
    queryType: string,
    params: Record<string, any>
  ): Promise<T | null> {
    const key = this.generateKey(queryType, params);
    const now = Date.now();

    // Try memory cache first (fastest)
    let entry = this.memoryCache.get(key);
    if (entry) {
      if (now - entry.timestamp < entry.ttl) {
        entry.accessCount++;
        entry.lastAccess = now;
        this.metrics.hits++;
        return entry.data as T;
      } else {
        this.memoryCache.delete(key);
      }
    }

    // Try persistent cache (slower but still fast)
    entry = this.persistentCache.get(key);
    if (entry) {
      if (now - entry.timestamp < entry.ttl) {
        entry.accessCount++;
        entry.lastAccess = now;
        this.metrics.hits++;

        // Promote to memory cache
        this.memoryCache.set(key, entry);
        return entry.data as T;
      } else {
        this.persistentCache.delete(key);
      }
    }

    this.metrics.misses++;
    return null;
  }

  /**
   * Store data in cache
   */
  public async set<T>(
    queryType: string,
    params: Record<string, any>,
    data: T,
    ttl: number = 300000 // 5 minutes default
  ): Promise<void> {
    const key = this.generateKey(queryType, params);
    const now = Date.now();

    const entry: CacheEntry<T> = {
      data,
      timestamp: now,
      ttl,
      accessCount: 0,
      lastAccess: now,
      hash: this.generateHash(data)
    };

    // Always store in memory cache
    this.memoryCache.set(key, entry);

    // Store in persistent cache if important
    if (this.shouldPersist(queryType)) {
      this.persistentCache.set(key, entry);
      this.savePersistentCache();
    }

    // Evict if caches are too large
    this.evictIfNeeded();
  }

  /**
   * Determine if query results should be persisted
   */
  private shouldPersist(queryType: string): boolean {
    const persistTypes = [
      'patientInfo',
      'treatmentList',
      'toothChart',
      'medicalTerms',
      'oenoCode'
    ];
    return persistTypes.includes(queryType);
  }

  /**
   * Evict least recently used entries if cache is full
   */
  private evictIfNeeded(): void {
    // Evict from memory cache
    if (this.memoryCache.size > this.maxMemorySize) {
      const entries = Array.from(this.memoryCache.entries());
      entries.sort((a, b) => a[1].lastAccess - b[1].lastAccess);

      const toRemove = entries.slice(0, Math.floor(this.maxMemorySize * 0.2));
      toRemove.forEach(([key]) => {
        this.memoryCache.delete(key);
        this.metrics.evictions++;
      });
    }

    // Evict from persistent cache
    if (this.persistentCache.size > this.maxPersistentSize) {
      const entries = Array.from(this.persistentCache.entries());
      entries.sort((a, b) => a[1].lastAccess - b[1].lastAccess);

      const toRemove = entries.slice(0, Math.floor(this.maxPersistentSize * 0.1));
      toRemove.forEach(([key]) => {
        this.persistentCache.delete(key);
        this.metrics.evictions++;
      });

      this.savePersistentCache();
    }
  }

  /**
   * Invalidate cache entries matching a pattern
   */
  public invalidate(pattern: string | RegExp): void {
    const regex = typeof pattern === 'string' ? new RegExp(pattern) : pattern;

    for (const key of this.memoryCache.keys()) {
      if (regex.test(key)) {
        this.memoryCache.delete(key);
      }
    }

    for (const key of this.persistentCache.keys()) {
      if (regex.test(key)) {
        this.persistentCache.delete(key);
      }
    }

    this.savePersistentCache();
  }

  /**
   * Load persistent cache from Chrome storage
   */
  private async loadPersistentCache(): Promise<void> {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      try {
        const result = await chrome.storage.local.get('ehrPersistentCache');
        if (result.ehrPersistentCache) {
          this.persistentCache = new Map(Object.entries(result.ehrPersistentCache));
        }
      } catch (error) {
        console.error('Failed to load persistent cache:', error);
      }
    }
  }

  /**
   * Save persistent cache to Chrome storage
   */
  private async savePersistentCache(): Promise<void> {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      try {
        const cacheObject = Object.fromEntries(this.persistentCache.entries());
        await chrome.storage.local.set({ ehrPersistentCache: cacheObject });
      } catch (error) {
        console.error('Failed to save persistent cache:', error);
      }
    }
  }

  /**
   * Get cache metrics
   */
  public getMetrics(): CacheMetrics {
    this.metrics.cacheSize = this.memoryCache.size + this.persistentCache.size;
    return { ...this.metrics };
  }

  /**
   * Clear all caches
   */
  public clear(): void {
    this.memoryCache.clear();
    this.persistentCache.clear();
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.remove('ehrPersistentCache');
    }
  }
}

// ============================================================================
// QUERY OPTIMIZER
// ============================================================================

export class QueryOptimizer {
  private cache: HungarianEHRCache;
  private medicalTerms: Map<string, string>;
  private oenoCodes: Map<string, string>;

  constructor(cache: HungarianEHRCache) {
    this.cache = cache;
    this.medicalTerms = new Map();
    this.oenoCodes = new Map();
    this.loadMedicalTerms();
  }

  /**
   * Load medical terms from configuration
   */
  private async loadMedicalTerms(): Promise<void> {
    try {
      const response = await fetch(chrome.runtime.getURL('configs/ehr-sites/hungarian/medical-terms.json'));
      const data = await response.json();

      // Flatten all categories into searchable maps
      for (const category of Object.values(data.categories)) {
        for (const subcategory of Object.values(category as any)) {
          if (typeof subcategory === 'object') {
            for (const [hu, en] of Object.entries(subcategory)) {
              this.medicalTerms.set(hu.toLowerCase(), en as string);
            }
          }
        }
      }

      // Load OENO codes
      for (const [code, description] of Object.entries(data.oeno.codes)) {
        this.oenoCodes.set(code, description as string);
      }
    } catch (error) {
      console.error('Failed to load medical terms:', error);
    }
  }

  /**
   * Optimize and execute query with caching
   */
  public async executeQuery(
    query: string,
    context: Record<string, any> = {}
  ): Promise<QueryResult> {
    const startTime = performance.now();

    // Normalize query
    const normalizedQuery = this.normalizeQuery(query);

    // Check cache first
    const cached = await this.cache.get('query', {
      query: normalizedQuery,
      context
    });

    if (cached) {
      return {
        data: cached,
        source: 'cache',
        responseTime: performance.now() - startTime,
        cached: true
      };
    }

    // Extract query intent and parameters
    const { intent, params } = this.analyzeQuery(normalizedQuery);

    // Execute query based on intent
    let result;
    switch (intent) {
      case 'oeno-code':
        result = this.handleOenoCodeQuery(params);
        break;
      case 'treatment-search':
        result = await this.handleTreatmentSearch(params);
        break;
      case 'patient-search':
        result = await this.handlePatientSearch(params);
        break;
      case 'tooth-info':
        result = await this.handleToothQuery(params);
        break;
      default:
        result = await this.handleGenericQuery(normalizedQuery, context);
    }

    // Cache the result
    const ttl = this.getTTL(intent);
    await this.cache.set('query', { query: normalizedQuery, context }, result, ttl);

    const responseTime = performance.now() - startTime;

    return {
      data: result,
      source: 'dom',
      responseTime,
      cached: false
    };
  }

  /**
   * Normalize query for better matching
   */
  private normalizeQuery(query: string): string {
    return query
      .toLowerCase()
      .trim()
      .replace(/\s+/g, ' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''); // Remove accents
  }

  /**
   * Analyze query to determine intent and extract parameters
   */
  private analyzeQuery(query: string): { intent: string; params: Record<string, any> } {
    // Check for OENO code pattern
    const oenoMatch = query.match(/\b(\d{4})\b/);
    if (oenoMatch) {
      return {
        intent: 'oeno-code',
        params: { code: oenoMatch[1] }
      };
    }

    // Check for tooth number pattern
    const toothMatch = query.match(/\b(\d{1,2})[-\s]*(es|as|os|ös)?\s*fog/);
    if (toothMatch) {
      return {
        intent: 'tooth-info',
        params: { toothNumber: toothMatch[1] }
      };
    }

    // Check for treatment keywords
    const treatmentKeywords = ['kezeles', 'beavatkozas', 'tomes', 'gyokerkezeles', 'korona'];
    if (treatmentKeywords.some(kw => query.includes(kw))) {
      return {
        intent: 'treatment-search',
        params: { query }
      };
    }

    // Check for patient keywords
    const patientKeywords = ['beteg', 'paciens', 'nev', 'taj'];
    if (patientKeywords.some(kw => query.includes(kw))) {
      return {
        intent: 'patient-search',
        params: { query }
      };
    }

    return {
      intent: 'generic',
      params: { query }
    };
  }

  /**
   * Handle OENO code lookup (instant response from cache)
   */
  private handleOenoCodeQuery(params: { code: string }): any {
    const description = this.oenoCodes.get(params.code);
    if (description) {
      return {
        code: params.code,
        description,
        source: 'oeno-database'
      };
    }
    return {
      code: params.code,
      description: 'Ismeretlen OENO kód',
      source: 'unknown'
    };
  }

  /**
   * Handle treatment search
   */
  private async handleTreatmentSearch(params: Record<string, any>): Promise<any> {
    // Use BrowserOS accessibility tree API
    const snapshot = await this.getInteractiveSnapshot();

    // Find treatment list elements
    const treatmentElements = this.findTreatmentElements(snapshot);

    // Extract and filter treatments
    const treatments = await this.extractTreatments(treatmentElements);

    return treatments;
  }

  /**
   * Handle patient search
   */
  private async handlePatientSearch(params: Record<string, any>): Promise<any> {
    const snapshot = await this.getInteractiveSnapshot();
    const patientElements = this.findPatientElements(snapshot);
    const patientInfo = await this.extractPatientInfo(patientElements);
    return patientInfo;
  }

  /**
   * Handle tooth information query
   */
  private async handleToothQuery(params: { toothNumber: string }): Promise<any> {
    const snapshot = await this.getInteractiveSnapshot();
    const chartElements = this.findToothChartElements(snapshot);
    const toothInfo = await this.extractToothInfo(chartElements, params.toothNumber);
    return toothInfo;
  }

  /**
   * Handle generic query
   */
  private async handleGenericQuery(query: string, context: Record<string, any>): Promise<any> {
    // Fallback to general content extraction
    const snapshot = await this.getInteractiveSnapshot();
    return { snapshot, query, context };
  }

  /**
   * Get TTL based on query intent
   */
  private getTTL(intent: string): number {
    const ttls: Record<string, number> = {
      'oeno-code': 86400000, // 24 hours (static data)
      'treatment-search': 30000, // 30 seconds
      'patient-search': 300000, // 5 minutes
      'tooth-info': 60000, // 1 minute
      'generic': 10000 // 10 seconds
    };
    return ttls[intent] || 10000;
  }

  // ============================================================================
  // HELPER METHODS (to be implemented with actual BrowserOS API)
  // ============================================================================

  private async getInteractiveSnapshot(): Promise<any> {
    // @ts-ignore - browserOS is injected by the extension
    return await chrome.browserOS.getInteractiveSnapshot();
  }

  private findTreatmentElements(snapshot: any): any[] {
    // Implementation depends on actual snapshot structure
    return [];
  }

  private findPatientElements(snapshot: any): any[] {
    return [];
  }

  private findToothChartElements(snapshot: any): any[] {
    return [];
  }

  private async extractTreatments(elements: any[]): Promise<any[]> {
    return [];
  }

  private async extractPatientInfo(elements: any[]): Promise<any> {
    return {};
  }

  private async extractToothInfo(elements: any[], toothNumber: string): Promise<any> {
    return {};
  }
}

// ============================================================================
// INITIALIZATION
// ============================================================================

// Global instance
let cacheInstance: HungarianEHRCache | null = null;
let optimizerInstance: QueryOptimizer | null = null;

export function initializeHungarianEHRCache(): void {
  if (!cacheInstance) {
    cacheInstance = new HungarianEHRCache();
    optimizerInstance = new QueryOptimizer(cacheInstance);
  }
}

export function getCache(): HungarianEHRCache {
  if (!cacheInstance) {
    initializeHungarianEHRCache();
  }
  return cacheInstance!;
}

export function getOptimizer(): QueryOptimizer {
  if (!optimizerInstance) {
    initializeHungarianEHRCache();
  }
  return optimizerInstance!;
}
