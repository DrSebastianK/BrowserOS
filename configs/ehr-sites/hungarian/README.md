# Hungarian EHR Support for BrowserOS

This directory contains comprehensive configurations and implementations to improve BrowserOS's handling of Hungarian Electronic Health Record (EHR) systems, specifically optimized for dental clinics.

## Overview

Hungarian EHR sites present unique challenges:
- **Language barriers**: Medical terminology, form fields, and buttons in Hungarian
- **Complex element structures**: Nested medical data requiring smart selectors
- **Performance requirements**: Doctors and assistants need instant (<200ms) responses
- **Dental-specific needs**: Tooth charts (odontograms), OENO codes, treatment tracking

This solution provides:
✅ **Lightning-fast responses** through multi-layer caching
✅ **Smart element finding** with Hungarian-specific selectors
✅ **Medical terminology database** for accurate understanding
✅ **Dental workflow optimization** for tooth charts and treatments
✅ **OENO code instant lookup** for Hungarian insurance codes

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    BrowserOS Agent Layer                     │
│  ┌────────────────────────────────────────────────────────┐ │
│  │  Query: "Milyen kezelés volt 21-es fognál?"           │ │
│  └────────────────────────────────────────────────────────┘ │
└───────────────────────────┬─────────────────────────────────┘
                            │
                ┌───────────▼──────────┐
                │  Query Optimizer     │
                │  - Intent Analysis   │
                │  - Parameter Extract │
                └───────────┬──────────┘
                            │
        ┌───────────────────┼───────────────────┐
        │                   │                   │
┌───────▼────────┐ ┌────────▼──────┐ ┌─────────▼────────┐
│ Multi-Layer    │ │ Medical Terms │ │ Site Config      │
│ Cache          │ │ Database      │ │ & Selectors      │
│ - Memory Cache │ │ - HU→EN       │ │ - EESZT          │
│ - Persistent   │ │ - OENO Codes  │ │ - MedWorks       │
│ - <200ms       │ │ - Dental      │ │ - Generic        │
└───────┬────────┘ └────────┬──────┘ └─────────┬────────┘
        │                   │                   │
        └───────────────────┼───────────────────┘
                            │
                ┌───────────▼──────────┐
                │  BrowserOS Core API  │
                │  - Accessibility Tree│
                │  - Element Finding   │
                │  - DOM Interaction   │
                └──────────────────────┘
```

---

## Files

### 1. `site-config.json`
**Purpose**: Site-specific element selectors and navigation strategies

**Contains**:
- EESZT (national Hungarian EHR) configuration
- MedWorks (popular dental EHR) configuration
- Generic Hungarian medical site fallbacks
- Login detection patterns
- Form field selectors
- Navigation menu mapping

**Example usage**:
```typescript
import siteConfig from './site-config.json';

const site = detectSite(currentURL); // Returns 'eeszt', 'medworks', or 'generic'
const selectors = siteConfig.sites[site].selectors;

// Find patient name field
const nameSelector = selectors.patient.name[0]; // Try first selector
const nameField = document.querySelector(nameSelector);
```

### 2. `medical-terms.json`
**Purpose**: Hungarian↔English medical terminology translation

**Contains**:
- **Dental terms**: fog (tooth), tömés (filling), gyökérkezelés (root canal)
- **Procedures**: vizsgálat (examination), röntgen (x-ray)
- **Conditions**: szuvasodás (caries), gyulladás (inflammation)
- **OENO codes**: Hungarian insurance procedure codes (e.g., 2101 = Egyfelületű kompozit tömés)
- **Tooth numbering**: FDI system mapping
- **Query patterns**: Common question structures

**Example usage**:
```typescript
import medicalTerms from './medical-terms.json';

// Translate Hungarian query
const query = "Milyen tömés volt?";
const terms = medicalTerms.categories.dental.treatments;
// terms["tömés"] = "filling"

// Lookup OENO code instantly
const code = "2101";
const description = medicalTerms.oeno.codes[code];
// "Egyfelületű kompozit tömés"
```

### 3. `dental-strategies.json`
**Purpose**: Advanced element finding strategies optimized for dental EHR

**Contains**:
- **Tooth chart detection**: SVG, canvas, and div-grid strategies
- **Treatment list extraction**: Table, list, and accordion parsers
- **Patient info extraction**: Multiple form layouts
- **Navigation optimization**: Menu item detection
- **Performance configs**: Caching, prefetching, parallelization

**Example usage**:
```typescript
import strategies from './dental-strategies.json';

// Find tooth chart using multiple strategies
for (const method of strategies.strategies.toothChart.methods) {
  const chart = findElement(method.selectors, method.validation);
  if (chart) {
    // Found tooth chart using SVG/canvas/div method
    break;
  }
}

// Enable prefetching when patient selected
if (event === 'patient-selected') {
  prefetch(strategies.optimizations.prefetch.triggers[0].prefetch);
  // Prefetches: treatmentList, patientInfo, toothChart
}
```

### 4. `cache-implementation.ts`
**Purpose**: Lightning-fast caching system for sub-200ms responses

**Contains**:
- **HungarianEHRCache class**: Multi-layer cache (memory + persistent)
- **QueryOptimizer class**: Intent analysis and smart query routing
- **Automatic invalidation**: Cache updates on DOM changes
- **LRU eviction**: Memory-efficient cache management
- **Chrome storage integration**: Persistent cache across sessions

**Example usage**:
```typescript
import { initializeHungarianEHRCache, getOptimizer } from './cache-implementation';

// Initialize on extension load
initializeHungarianEHRCache();

// Execute query with caching
const optimizer = getOptimizer();
const result = await optimizer.executeQuery(
  "Milyen kezelés volt 21-es fognál?",
  { patientId: "12345" }
);

console.log(result.responseTime); // <200ms on cache hit
console.log(result.cached); // true/false
console.log(result.data); // Treatment information
```

---

## Quick Start

### Step 1: Integration into BrowserOS Agent

The browseros-agent is a Chrome extension (submodule at `packages/browseros/resources/files/ai_side_panel/`). To integrate:

1. **Copy configuration files** to the extension:
   ```bash
   cp -r configs/ehr-sites/hungarian packages/browseros/resources/files/ai_side_panel/configs/
   ```

2. **Import in background.js**:
   ```typescript
   // At the top of background.js
   import { initializeHungarianEHRCache, getOptimizer } from './configs/hungarian/cache-implementation';

   // Initialize on extension load
   chrome.runtime.onInstalled.addListener(() => {
     initializeHungarianEHRCache();
   });
   ```

3. **Modify query handler** (in background.js message handler):
   ```typescript
   chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
     if (message.type === 'QUERY') {
       const optimizer = getOptimizer();
       const result = await optimizer.executeQuery(message.query, message.context);
       sendResponse(result);
     }
   });
   ```

### Step 2: Site Detection

Detect which Hungarian EHR system is currently loaded:

```typescript
function detectHungarianEHRSite(): string {
  const url = window.location.hostname;

  if (url.includes('eeszt.gov.hu')) return 'eeszt';
  if (url.includes('medworks')) return 'medworks';

  // Check for Hungarian medical patterns
  const hasHungarianMedical = document.querySelector(
    '[lang="hu"], [data-field*="beteg"], [data-field*="kezeles"]'
  );

  return hasHungarianMedical ? 'generic' : null;
}
```

### Step 3: Load Site-Specific Selectors

```typescript
import siteConfig from './configs/hungarian/site-config.json';

const currentSite = detectHungarianEHRSite();
const config = siteConfig.sites[currentSite];

// Use selectors for element finding
const treatmentList = document.querySelector(config.selectors.treatments.list[0]);
```

---

## Common Use Cases

### Use Case 1: "Milyen kezelés volt 21-es fognál?"
**Translation**: "What treatment was done on tooth #21?"

**Workflow**:
1. Query optimizer detects `tooth-info` intent
2. Extracts tooth number: `21`
3. Checks cache (cache key: `tooth-info:21`)
4. If cache miss:
   - Uses `dental-strategies.json` to find tooth chart
   - Locates tooth #21 element
   - Extracts treatment data from chart
5. Returns result in <200ms (cached) or <1000ms (fresh)

**Implementation**:
```typescript
const result = await optimizer.executeQuery("Milyen kezelés volt 21-es fognál?");
// Result: {
//   toothNumber: 21,
//   treatments: [
//     { date: "2024-10-15", code: "2101", description: "Egyfelületű kompozit tömés" }
//   ],
//   responseTime: 150
// }
```

### Use Case 2: "2101 kód mit jelent?"
**Translation**: "What does code 2101 mean?"

**Workflow**:
1. Query optimizer detects `oeno-code` intent
2. Extracts code: `2101`
3. Instantly looks up in `medical-terms.json` (no DOM access needed!)
4. Returns result in <5ms

**Implementation**:
```typescript
const result = await optimizer.executeQuery("2101 kód mit jelent?");
// Result: {
//   code: "2101",
//   description: "Egyfelületű kompozit tömés",
//   responseTime: 3
// }
```

### Use Case 3: "Mikor volt az utolsó gyökérkezelés?"
**Translation**: "When was the last root canal?"

**Workflow**:
1. Query optimizer detects `treatment-search` intent
2. Recognizes "gyökérkezelés" (root canal) from `medical-terms.json`
3. Checks cache for recent treatment list
4. If cache miss:
   - Uses `site-config.json` to find treatment list
   - Extracts all treatments
   - Filters for root canal procedures (OENO codes 3101-3103)
   - Sorts by date
5. Returns most recent

**Implementation**:
```typescript
const result = await optimizer.executeQuery("Mikor volt az utolsó gyökérkezelés?");
// Result: {
//   treatment: {
//     date: "2024-09-20",
//     code: "3101",
//     description: "Gyökérkezelés egygyökerű fog",
//     tooth: 21
//   },
//   responseTime: 180
// }
```

---

## Performance Optimizations

### 1. Multi-Layer Caching

```
┌─────────────────────────────────────────────────┐
│  Memory Cache (100 entries, <5ms access)       │
│  - Most frequent queries                        │
│  - OENO codes                                   │
│  - Current patient data                         │
└─────────────────────────────────────────────────┘
                    ↓ Fallback
┌─────────────────────────────────────────────────┐
│  Persistent Cache (1000 entries, <50ms access) │
│  - Treatment history                            │
│  - Patient records                              │
│  - Tooth chart states                           │
└─────────────────────────────────────────────────┘
                    ↓ Fallback
┌─────────────────────────────────────────────────┐
│  DOM Extraction (<1000ms)                       │
│  - Accessibility tree query                     │
│  - Element finding via strategies               │
│  - Data extraction and parsing                  │
└─────────────────────────────────────────────────┘
```

### 2. Prefetching

When a patient is selected, automatically prefetch common data:

```typescript
// Defined in dental-strategies.json
"triggers": [
  {
    "event": "patient-selected",
    "prefetch": ["treatmentList", "patientInfo", "toothChart"]
  }
]
```

This ensures the first query is <200ms because data is already cached.

### 3. Parallel Execution

Multiple strategies run in parallel for faster element finding:

```typescript
// From dental-strategies.json
"parallelization": {
  "enabled": true,
  "maxConcurrent": 5,
  "strategies": ["toothChart", "treatmentList", "patientInfo"]
}
```

### 4. Smart TTL (Time To Live)

Different query types have different cache durations:

| Query Type | TTL | Reason |
|------------|-----|--------|
| OENO Code | 24 hours | Static reference data |
| Patient Info | 5 minutes | Changes occasionally |
| Treatment List | 30 seconds | Updated during sessions |
| Tooth Info | 1 minute | Changes during treatment |

---

## Extending the Configuration

### Adding a New Hungarian EHR Site

1. **Edit `site-config.json`**:
   ```json
   {
     "sites": {
       "myehr": {
         "name": "MyEHR System",
         "domains": ["myehr.hu"],
         "language": "hu",
         "selectors": {
           "patient": {
             "name": ["#patient-name", ".beteg-nev"]
           },
           "treatments": {
             "list": ["#treatments", ".kezeleslista"]
           }
         }
       }
     }
   }
   ```

2. **Update site detection**:
   ```typescript
   if (url.includes('myehr.hu')) return 'myehr';
   ```

### Adding New Medical Terms

1. **Edit `medical-terms.json`**:
   ```json
   {
     "categories": {
       "dental": {
         "treatments": {
           "új kezelés": "new treatment"
         }
       }
     }
   }
   ```

2. **Terms are automatically indexed** by the QueryOptimizer on load

### Adding New OENO Codes

```json
{
  "oeno": {
    "codes": {
      "9999": "Új OENO kód leírása"
    }
  }
}
```

---

## Testing

### Test Caching Performance

```typescript
import { getCache } from './cache-implementation';

const cache = getCache();

// First query (cache miss)
console.time('First query');
const result1 = await optimizer.executeQuery("2101 kód mit jelent?");
console.timeEnd('First query'); // ~50ms

// Second query (cache hit)
console.time('Second query');
const result2 = await optimizer.executeQuery("2101 kód mit jelent?");
console.timeEnd('Second query'); // <5ms

// Check metrics
console.log(cache.getMetrics());
// { hits: 1, misses: 1, cacheSize: 1, averageResponseTime: 27.5 }
```

### Test Element Finding

```typescript
import strategies from './dental-strategies.json';

// Test tooth chart detection
const toothChart = findElementByStrategy(strategies.strategies.toothChart);
console.assert(toothChart !== null, "Tooth chart should be found");

// Test treatment list extraction
const treatments = extractTreatments(strategies.strategies.treatmentList);
console.assert(treatments.length > 0, "Should extract treatments");
```

---

## Troubleshooting

### Issue: "Elements not found on Hungarian EHR site"

**Solution 1**: Check site detection
```typescript
const site = detectHungarianEHRSite();
console.log('Detected site:', site); // Should be 'eeszt', 'medworks', or 'generic'
```

**Solution 2**: Inspect actual selectors
```javascript
// Open browser DevTools on the EHR site
document.querySelectorAll('[class*="kezeles"]'); // Find treatment elements
document.querySelectorAll('[class*="beteg"]'); // Find patient elements
document.querySelectorAll('[data-field]'); // Find data fields
```

**Solution 3**: Add custom selectors to `site-config.json`

### Issue: "Slow responses (>1000ms)"

**Solution 1**: Check cache metrics
```typescript
const cache = getCache();
console.log(cache.getMetrics());
// If hit rate is low (<50%), increase cache size or TTL
```

**Solution 2**: Enable prefetching
```typescript
// Make sure prefetch is enabled in dental-strategies.json
"prefetch": {
  "enabled": true
}
```

**Solution 3**: Use parallel execution
```typescript
// Enable in dental-strategies.json
"parallelization": {
  "enabled": true,
  "maxConcurrent": 5
}
```

### Issue: "Medical terms not recognized"

**Solution**: Add terms to `medical-terms.json` in the appropriate category

### Issue: "OENO codes not found"

**Solution**: Verify code format (should be 4 digits) and add to `medical-terms.json` under `oeno.codes`

---

## Performance Metrics

Expected performance after integration:

| Query Type | First Time | Cached | Target |
|------------|-----------|--------|--------|
| OENO Code Lookup | 50ms | **3ms** | ✅ <200ms |
| Treatment Search | 800ms | **150ms** | ✅ <200ms |
| Patient Info | 600ms | **120ms** | ✅ <200ms |
| Tooth Info | 900ms | **180ms** | ✅ <200ms |
| Generic Query | 1000ms | **200ms** | ⚠️ <1000ms |

**Cache Hit Rate Target**: >80% after 10 minutes of usage

---

## Future Enhancements

1. **Machine Learning**: Train model on Hungarian EHR patterns for better element detection
2. **Voice Queries**: Support for Hungarian voice input ("Huszonegyes fog utolsó kezelése")
3. **OCR Integration**: Extract data from scanned documents and images
4. **Multi-Site Sync**: Sync patient data across different Hungarian EHR systems
5. **Real-Time Updates**: WebSocket-based live updates when treatments are added
6. **Offline Mode**: Full functionality even without internet connection

---

## Support

For issues or questions:
1. Check this README troubleshooting section
2. Inspect browser console for errors
3. Verify configurations are loaded correctly
4. File an issue in the BrowserOS repository

---

## License

Part of the BrowserOS project. See main LICENSE file.

---

## Authors

- Hungarian EHR Configuration System v1.0.0
- Optimized for dental clinics
- Last updated: 2025-10-25
