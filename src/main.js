import {dataStore} from "./core/data-store.js";
import {parseCSV,rowsToObjects} from "./io/csv.js";
import {describe} from "./analysis/statistics.js";
import {algorithmRegistry} from "./quantum/algorithm-registry.js";
import {BackendClient} from "./services/backend-client.js";
import {DataAnalyzerUI, mountAccountControls} from "./ui/analysis-ui.js";
import {dataSourceManager} from "./data/data-source-manager.js";
import {runAnalysis} from "./analysis/neutron-service.js";
import {AICore} from "./ai-core/index.js";
/* Extension bridge while legacy UI logic is migrated in tested increments. */
globalThis.DataAnalyzer=Object.freeze({dataStore,parseCSV,rowsToObjects,describe,algorithmRegistry,createBackendClient:options=>new BackendClient(options),dataSourceManager,runAnalysis,AICore});
globalThis.DataAnalyzerUI=DataAnalyzerUI;
/* Navigation controls are static in index.html; synchronize their state with the internal history. */
globalThis.AppNavigation?.refresh?.();

document.documentElement.dataset.dataAnalyzerCore="loaded";

/* Make Supabase account access visible directly on the home screen. */
mountAccountControls(document.getElementById("accountControls"));
