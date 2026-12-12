import editorWorker from '../../../node_modules/monaco-editor/esm/vs/editor/editor.worker.js?worker';
import yamlWorker from '../../../node_modules/monaco-yaml/yaml.worker.js?worker';
import * as monaco from 'monaco-editor';
import { configureMonacoYaml } from 'monaco-yaml';
import '../../../node_modules/monaco-editor/min/vs/editor/editor.main.css';
import { formatSchema } from './format';
import { schemaDocument } from './language';
import type { SchemaDoc } from './types';

self.MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    return label === 'yaml' ? new yamlWorker() : new editorWorker();
  }
};

let yamlHandle: ReturnType<typeof configureMonacoYaml> | null = null;
let formatting: monaco.IDisposable | null = null;
let modelSeq = 0;

/** Identifiant de modèle sans `crypto.randomUUID`, absent hors contexte sûr (HTTP sur le téléphone). */
export function nextModelUri(kind: string): string {
  modelSeq += 1;
  return `file:///${kind}/${modelSeq}.md`;
}

/** Chrome Android plante au montage ou à la saisie quand EditContext est actif. */
function preferTextArea(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (/Android/i.test(navigator.userAgent)) return true;
  return window.matchMedia('(pointer: coarse)').matches && window.matchMedia('(max-width: 639px)').matches;
}

function createEditor(host: HTMLElement, options: monaco.editor.IStandaloneEditorConstructionOptions) {
  const next = preferTextArea() ? { ...options, editContext: false } : options;
  try {
    return monaco.editor.create(host, next);
  } catch (error) {
    if (next.editContext === false) throw error;
    return monaco.editor.create(host, { ...next, editContext: false });
  }
}

function installFormatter() {
  if (formatting) return;
  formatting = monaco.languages.registerDocumentFormattingEditProvider('yaml', {
    displayName: 'schéma',
    provideDocumentFormattingEdits(model) {
      const text = model.getValue();
      const next = formatSchema(text);
      if (next === text) return [];
      return [{ range: model.getFullModelRange(), text: next }];
    }
  });
}

export function mountYaml(
  host: HTMLElement,
  value: string,
  entries: { id: string; type: string; name: string; doc?: SchemaDoc }[],
  onChange: (text: string) => void,
  modelUri = 'file:///exercise/schema.yaml'
) {
  const options = {
    enableSchemaRequest: false,
    format: { enable: false },
    schemas: [{
      uri: 'http://fc-coach-notebook/schema-0.json',
      fileMatch: ['schema.yaml', '*.yaml', 'file:///exercise/schema.yaml', 'file:///clone/*.yaml'],
      schema: schemaDocument(entries)
    }]
  };
  installFormatter();
  if (!yamlHandle) yamlHandle = configureMonacoYaml(monaco, options);
  else void yamlHandle.update(options);
  const address = monaco.Uri.parse(modelUri);
  monaco.editor.getModel(address)?.dispose();
  const model = monaco.editor.createModel(value, 'yaml', address);
  const editor = createEditor(host, {
    model,
    automaticLayout: true,
    minimap: { enabled: false },
    overviewRulerLanes: 0,
    overviewRulerBorder: false,
    scrollbar: { useShadows: false },
    fontSize: 14,
    tabSize: 2,
    scrollBeyondLastLine: false
  });
  editor.onDidChangeModelContent(() => onChange(editor.getValue()));
  return editor;
}

export function mountXml(host: HTMLElement, value: string, onChange: (text: string) => void) {
  const modelUri = monaco.Uri.parse('file:///element/drawing.svg');
  monaco.editor.getModel(modelUri)?.dispose();
  const model = monaco.editor.createModel(value, 'xml', modelUri);
  const editor = createEditor(host, {
    model,
    automaticLayout: true,
    minimap: { enabled: false },
    overviewRulerLanes: 0,
    overviewRulerBorder: false,
    scrollbar: { useShadows: false },
    fontSize: 14,
    tabSize: 2,
    scrollBeyondLastLine: false
  });
  editor.onDidChangeModelContent(() => onChange(editor.getValue()));
  return editor;
}

export function mountMarkdown(host: HTMLElement, value: string, onChange: (text: string) => void, uri = 'file:///exercise/content.md') {
  const modelUri = monaco.Uri.parse(uri);
  monaco.editor.getModel(modelUri)?.dispose();
  const model = monaco.editor.createModel(value, 'markdown', modelUri);
  const narrow = window.matchMedia('(max-width: 639px)').matches;
  const editor = createEditor(host, {
    model,
    automaticLayout: true,
    minimap: { enabled: false },
    overviewRulerLanes: 0,
    overviewRulerBorder: false,
    scrollbar: { useShadows: false },
    fontSize: narrow ? 16 : 14,
    lineNumbers: 'off',
    wordWrap: 'on',
    scrollBeyondLastLine: false
  });
  editor.onDidChangeModelContent(() => onChange(editor.getValue()));
  return editor;
}
