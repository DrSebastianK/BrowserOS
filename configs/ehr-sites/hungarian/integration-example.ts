/**
 * Integration Example for Hungarian EHR Support
 *
 * This file shows how to integrate the Hungarian EHR configurations
 * into the BrowserOS agent (background.js and content.js)
 */

// ============================================================================
// STEP 1: Import configurations and implementations
// ============================================================================

import siteConfig from './site-config.json';
import medicalTerms from './medical-terms.json';
import dentalStrategies from './dental-strategies.json';
import {
  initializeHungarianEHRCache,
  getOptimizer,
  getCache,
  type QueryResult
} from './cache-implementation';

// ============================================================================
// STEP 2: Initialize on extension load
// ============================================================================

// In background.js or service worker:
chrome.runtime.onInstalled.addListener(() => {
  console.log('[Hungarian EHR] Initializing support...');
  initializeHungarianEHRCache();
  console.log('[Hungarian EHR] Initialized successfully');
});

// ============================================================================
// STEP 3: Site detection and configuration loading
// ============================================================================

/**
 * Detect which Hungarian EHR site is currently active
 */
function detectHungarianEHRSite(url: string = window.location.hostname): string | null {
  // Check each configured site
  for (const [siteKey, siteData] of Object.entries(siteConfig.sites)) {
    if (siteKey === 'generic') continue; // Skip generic, use as fallback

    for (const domain of siteData.domains) {
      const regex = new RegExp(domain.replace('*', '.*'));
      if (regex.test(url)) {
        console.log(`[Hungarian EHR] Detected site: ${siteData.name}`);
        return siteKey;
      }
    }
  }

  // Check if page contains Hungarian medical content
  const hasHungarianContent = document.body.innerHTML.match(
    /beteg|páciens|kezelés|fogászat|TAJ szám|orvos/i
  );

  if (hasHungarianContent) {
    console.log('[Hungarian EHR] Detected generic Hungarian medical site');
    return 'generic';
  }

  return null;
}

/**
 * Load site-specific configuration
 */
function getSiteConfig(siteKey: string) {
  return siteConfig.sites[siteKey] || siteConfig.sites.generic;
}

// ============================================================================
// STEP 4: Enhanced element finding with Hungarian selectors
// ============================================================================

/**
 * Find element using Hungarian EHR strategies
 */
async function findElementHungarian(
  elementType: 'patient' | 'treatments' | 'dental' | 'forms' | 'navigation',
  subType: string,
  siteKey: string = 'generic'
): Promise<Element | null> {
  const config = getSiteConfig(siteKey);
  const selectors = config.selectors[elementType];

  if (!selectors || !selectors[subType]) {
    console.warn(`[Hungarian EHR] No selectors found for ${elementType}.${subType}`);
    return null;
  }

  const selectorList = Array.isArray(selectors[subType])
    ? selectors[subType]
    : [selectors[subType]];

  // Try each selector in priority order
  for (const selector of selectorList) {
    try {
      const element = document.querySelector(selector);
      if (element) {
        console.log(`[Hungarian EHR] Found ${elementType}.${subType} using: ${selector}`);
        return element;
      }
    } catch (error) {
      console.warn(`[Hungarian EHR] Invalid selector: ${selector}`, error);
    }
  }

  console.warn(`[Hungarian EHR] Element not found: ${elementType}.${subType}`);
  return null;
}

/**
 * Find elements using BrowserOS accessibility tree + Hungarian strategies
 */
async function findElementsWithAccessibilityTree(
  strategyName: 'toothChart' | 'treatmentList' | 'patientInfo' | 'navigationMenu'
): Promise<any[]> {
  // Get interactive snapshot from BrowserOS
  // @ts-ignore
  const snapshot = await chrome.browserOS.getInteractiveSnapshot();

  const strategy = dentalStrategies.strategies[strategyName];
  if (!strategy) {
    console.warn(`[Hungarian EHR] Strategy not found: ${strategyName}`);
    return [];
  }

  const foundElements: any[] = [];

  // Try each method in the strategy
  for (const method of strategy.methods) {
    // Filter snapshot nodes matching selectors
    for (const selector of method.selectors) {
      const matchingNodes = snapshot.nodes.filter((node: any) => {
        // Check if node matches selector pattern
        return matchesSelector(node, selector);
      });

      // Validate found nodes
      for (const node of matchingNodes) {
        if (validateNode(node, method.validation)) {
          foundElements.push(node);
        }
      }
    }

    if (foundElements.length > 0) {
      console.log(`[Hungarian EHR] Found ${foundElements.length} elements using ${method.type}`);
      break; // Stop at first successful method
    }
  }

  return foundElements;
}

/**
 * Check if accessibility node matches selector
 */
function matchesSelector(node: any, selector: string): boolean {
  // Simple selector matching (can be enhanced)
  if (selector.startsWith('.')) {
    return node.attributes?.class?.includes(selector.substring(1));
  }
  if (selector.startsWith('#')) {
    return node.attributes?.id === selector.substring(1);
  }
  if (selector.includes('[')) {
    const match = selector.match(/\[(.+?)(?:=|~=|\*=)?['"]?(.+?)?['"]?\]/);
    if (match) {
      const [, attr, value] = match;
      return value
        ? node.attributes?.[attr]?.includes(value)
        : attr in (node.attributes || {});
    }
  }
  return node.htmlTag === selector;
}

/**
 * Validate node against strategy requirements
 */
function validateNode(node: any, validation: any): boolean {
  if (!validation) return true;

  if (validation.minChildren && node.childCount < validation.minChildren) {
    return false;
  }
  if (validation.maxChildren && node.childCount > validation.maxChildren) {
    return false;
  }
  if (validation.requireAttribute) {
    const attrs = Array.isArray(validation.requireAttribute)
      ? validation.requireAttribute
      : [validation.requireAttribute];
    for (const attr of attrs) {
      if (!(attr in (node.attributes || {}))) {
        return false;
      }
    }
  }

  return true;
}

// ============================================================================
// STEP 5: Query handling with caching
// ============================================================================

/**
 * Handle user query with Hungarian EHR optimization
 */
async function handleHungarianQuery(
  query: string,
  context: Record<string, any> = {}
): Promise<QueryResult> {
  console.log(`[Hungarian EHR] Processing query: "${query}"`);

  // Add site context
  const siteKey = detectHungarianEHRSite();
  if (siteKey) {
    context.site = siteKey;
    context.siteConfig = getSiteConfig(siteKey);
  }

  // Execute query with caching
  const optimizer = getOptimizer();
  const result = await optimizer.executeQuery(query, context);

  console.log(`[Hungarian EHR] Query completed in ${result.responseTime}ms (cached: ${result.cached})`);

  // Log metrics
  const cache = getCache();
  const metrics = cache.getMetrics();
  console.log(`[Hungarian EHR] Cache stats - Hits: ${metrics.hits}, Misses: ${metrics.misses}, Size: ${metrics.cacheSize}`);

  return result;
}

// ============================================================================
// STEP 6: Message handlers for extension
// ============================================================================

/**
 * Background script message handler
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('[Hungarian EHR] Message received:', message.type);

  switch (message.type) {
    case 'HUNGARIAN_EHR_QUERY':
      handleHungarianQuery(message.query, message.context)
        .then(result => sendResponse({ success: true, result }))
        .catch(error => sendResponse({ success: false, error: error.message }));
      return true; // Keep channel open for async response

    case 'DETECT_HUNGARIAN_EHR':
      const siteKey = detectHungarianEHRSite(message.url);
      sendResponse({
        success: true,
        siteKey,
        isHungarianEHR: siteKey !== null
      });
      break;

    case 'GET_SITE_CONFIG':
      const config = getSiteConfig(message.siteKey);
      sendResponse({ success: true, config });
      break;

    case 'FIND_ELEMENT':
      findElementHungarian(message.elementType, message.subType, message.siteKey)
        .then(element => sendResponse({
          success: true,
          found: element !== null,
          selector: element ? element.getAttribute('class') : null
        }))
        .catch(error => sendResponse({ success: false, error: error.message }));
      return true;

    case 'GET_CACHE_METRICS':
      const cache = getCache();
      const metrics = cache.getMetrics();
      sendResponse({ success: true, metrics });
      break;

    case 'CLEAR_CACHE':
      getCache().clear();
      sendResponse({ success: true });
      break;

    default:
      console.warn('[Hungarian EHR] Unknown message type:', message.type);
  }
});

// ============================================================================
// STEP 7: Content script integration
// ============================================================================

/**
 * Content script: Monitor page and prefetch data
 */
function initContentScriptMonitoring() {
  console.log('[Hungarian EHR] Content script initializing...');

  // Detect if this is a Hungarian EHR site
  const siteKey = detectHungarianEHRSite();
  if (!siteKey) {
    console.log('[Hungarian EHR] Not a Hungarian EHR site, skipping');
    return;
  }

  console.log(`[Hungarian EHR] Monitoring ${siteKey} site`);

  // Listen for patient selection events
  const config = getSiteConfig(siteKey);
  if (config.selectors.patient) {
    observePatientSelection(config);
  }

  // Listen for navigation events
  if (config.selectors.navigation) {
    observeNavigation(config);
  }

  // Setup DOM mutation observer for dynamic content
  setupMutationObserver(config);
}

/**
 * Observe patient selection to trigger prefetching
 */
function observePatientSelection(config: any) {
  const selectors = config.selectors.patient;
  if (!selectors || !selectors.name) return;

  // Watch for changes to patient name field
  for (const selector of selectors.name) {
    const element = document.querySelector(selector);
    if (element) {
      element.addEventListener('change', () => {
        console.log('[Hungarian EHR] Patient selected, triggering prefetch');
        chrome.runtime.sendMessage({
          type: 'PATIENT_SELECTED',
          prefetch: dentalStrategies.optimizations.prefetch.triggers[0].prefetch
        });
      });
    }
  }
}

/**
 * Observe navigation to invalidate cache
 */
function observeNavigation(config: any) {
  let lastPath = window.location.pathname;

  // Watch for URL changes (SPA navigation)
  setInterval(() => {
    if (window.location.pathname !== lastPath) {
      console.log('[Hungarian EHR] Navigation detected, invalidating cache');
      lastPath = window.location.pathname;

      chrome.runtime.sendMessage({
        type: 'INVALIDATE_CACHE',
        pattern: 'navigation'
      });
    }
  }, 1000);
}

/**
 * Setup mutation observer for dynamic content
 */
function setupMutationObserver(config: any) {
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      // Check if treatment list or patient info changed
      if (mutation.type === 'childList' || mutation.type === 'characterData') {
        const target = mutation.target as Element;

        // Check if it's a treatment list update
        const isTreatmentList = config.selectors.treatments?.list?.some((sel: string) => {
          return target.matches(sel) || target.closest(sel);
        });

        if (isTreatmentList) {
          console.log('[Hungarian EHR] Treatment list updated, invalidating cache');
          chrome.runtime.sendMessage({
            type: 'INVALIDATE_CACHE',
            pattern: 'treatmentList'
          });
        }
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });
}

// ============================================================================
// STEP 8: Initialize content script
// ============================================================================

if (typeof window !== 'undefined') {
  // Running in content script context
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initContentScriptMonitoring);
  } else {
    initContentScriptMonitoring();
  }
}

// ============================================================================
// STEP 9: Export public API
// ============================================================================

export {
  detectHungarianEHRSite,
  getSiteConfig,
  findElementHungarian,
  findElementsWithAccessibilityTree,
  handleHungarianQuery,
  initContentScriptMonitoring
};

// ============================================================================
// USAGE EXAMPLES
// ============================================================================

/*

Example 1: From side panel UI (sidepanel.js)
---------------------------------------------

async function askQuestion() {
  const query = document.getElementById('query-input').value;

  // Send to background script
  const response = await chrome.runtime.sendMessage({
    type: 'HUNGARIAN_EHR_QUERY',
    query: query,
    context: {
      currentURL: window.location.href
    }
  });

  if (response.success) {
    console.log('Response time:', response.result.responseTime, 'ms');
    console.log('Cached:', response.result.cached);
    console.log('Data:', response.result.data);

    // Display result
    displayResult(response.result.data);
  }
}


Example 2: From content script (content.js)
---------------------------------------------

// Detect site
const siteKey = detectHungarianEHRSite();

if (siteKey) {
  // Find patient name field
  const nameField = await findElementHungarian('patient', 'name', siteKey);
  if (nameField) {
    console.log('Patient name:', nameField.value);
  }

  // Find treatment list
  const treatments = await findElementsWithAccessibilityTree('treatmentList');
  console.log('Found', treatments.length, 'treatments');
}


Example 3: Quick OENO code lookup
-----------------------------------

const result = await handleHungarianQuery("2101 kód mit jelent?");
// Returns instantly (<5ms) from medical-terms.json:
// { code: "2101", description: "Egyfelületű kompozit tömés", responseTime: 3 }


Example 4: Treatment search with caching
------------------------------------------

// First call - fetches from DOM (slow)
const result1 = await handleHungarianQuery(
  "Milyen kezelés volt 21-es fognál?",
  { patientId: "12345" }
);
console.log(result1.responseTime); // ~800ms

// Second call - from cache (fast!)
const result2 = await handleHungarianQuery(
  "Milyen kezelés volt 21-es fognál?",
  { patientId: "12345" }
);
console.log(result2.responseTime); // ~150ms


Example 5: Check cache metrics
--------------------------------

const response = await chrome.runtime.sendMessage({
  type: 'GET_CACHE_METRICS'
});

console.log('Cache hit rate:',
  (response.metrics.hits / (response.metrics.hits + response.metrics.misses) * 100).toFixed(1) + '%'
);

*/
