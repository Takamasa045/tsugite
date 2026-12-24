import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import { init, plan, make, exportVideo, environment, status, cleanPreview } from './core.mjs';
import { revise } from './revision.mjs';
import { revisionReport } from './revision-report.mjs';
import { review } from './review.mjs';
import { addNote, pack, importPack, tasteHome } from './taste.mjs';
import { addPlugin, newPlugin, plugin,bundledPlugin } from './plugins.mjs';
import { locked, json, readJSON, write, fail } from './files.mjs';
import { migrate } from './migrate.mjs';
import {template,initTemplate,installSkill,addKnowledge} from './packs.mjs';
import {analyze} from './analysis.mjs';
import {addArchive,acquireNpm} from './acquire.mjs';
import { parse } from 'yaml';
import {
  extractLangOption,
  normalizeLanguage,
  resolveLanguageFromEnvironment,
  t
} from './i18n.mjs';

export const help = t('cli.help');

export async function dispatch(command, args = [], root = process.cwd()) {
  // Shared command dispatcher is the sole mutation path for CLI and MCP.
  if (command === 'check') return environment(root);
  if (command === 'status') return status(root);
  if (command === 'plan') return plan(root);
  if (command === 'make') return make(root);
  if (command === 'export') return exportVideo(root);
  if (command === 'clean') return cleanPreview(root);
  if (command === 'note' && args.length === 1) return locked(root, () => addNote(root,args[0]));
  fail('Unsupported operation; approvals exist only in the confirmation page');
}
export const browser = {
  open(url) {
    const executable = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'rundll32' : 'xdg-open';
    const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler',url] : [url];
    const child = spawn(executable,args,{stdio:'ignore',windowsHide:true}); child.on('error',()=>{}); child.unref();
  }
};
function resolveCliLanguage(cliLang, projectLang) {
  if (cliLang !== undefined && !normalizeLanguage(cliLang)) fail(t('cli.lang_unsupported'));
  return resolveLanguageFromEnvironment({ cliLang, projectLang }).language;
}

function optionValue(argv, name) {
  const index = argv.indexOf(name);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith('-')) return undefined;
  return value;
}

async function readProjectLang(rootHint) {
  try {
    const root = await fs.realpath(path.resolve(rootHint || process.cwd()));
    const parsed = parse(await fs.readFile(path.join(root, 'tsugite.yaml'), 'utf8'), { maxAliasCount: 0 });
    return typeof parsed?.lang === 'string' ? parsed.lang : undefined;
  } catch {
    return undefined;
  }
}

export async function main(argv = process.argv.slice(2)) {
  const extracted = extractLangOption(argv);
  if (!extracted.argv.length || extracted.argv.includes('--help')) {
    const projectLang = await readProjectLang(optionValue(extracted.argv, '--project'));
    process.stdout.write(t('cli.help', undefined, resolveCliLanguage(extracted.lang, projectLang)));
    return;
  }
  const command = extracted.argv[0], options = { project:{type:'string'}, json:{type:'boolean'} };
  const perCommand = {
    init:{'from-v1':{type:'string'},flatten:{type:'string'},'archive-v1':{type:'boolean'},template:{type:'string'},pack:{type:'string'}}, check:{status:{type:'boolean'}},
    plan:{'no-review':{type:'boolean'},open:{type:'boolean'},'no-open':{type:'boolean'},review:{type:'boolean'},port:{type:'string'}},
    revise:{changes:{type:'string'},apply:{type:'string'},proposal:{type:'string'}},
    make:{}, export:{}, note:{group:{type:'string'},global:{type:'boolean'},pack:{type:'string'},import:{type:'string'}}, clean:{},
    plugin:{id:{type:'string'},to:{type:'string'},mock:{type:'boolean'},model:{type:'string'},output:{type:'string'},seconds:{type:'string'},'private-guide':{type:'string'},request:{type:'string'},entry:{type:'string'},brief:{type:'boolean'}}, mcp:{}
  };
  if (!Object.hasOwn(perCommand,command)) fail('Unknown command');
  const {values,positionals} = parseArgs({ args:extracted.argv.slice(1), options:{...options,...perCommand[command]},allowPositionals:true,strict:true });
  const root = await fs.realpath(path.resolve(values.project || process.cwd()));
  const language = resolveCliLanguage(extracted.lang, await readProjectLang(root));
  let result;
  if (command === 'mcp') {
    if (positionals.length) fail('Unexpected arguments');
    const { startMcp } = await import('./mcp.mjs'); await startMcp(root); return;
  }
  if (command === 'init') {
    if(values.flatten&&!values['from-v1'])fail('--flatten needs an explicitly selected v1 project');
    if(values['archive-v1']&&!values['from-v1'])fail('--archive-v1 needs an explicitly selected v1 project');
    if([values['from-v1'],values.template,values.pack].filter(Boolean).length>1)fail('Choose one init mode');
    if(values.pack){if(positionals.length)fail('Template export does not take a directory');await fs.writeFile(path.resolve(root,values.pack),json(await template(root)),{flag:'wx',mode:0o600});result={exported:true};}
    else {
      if (positionals.length !== 1) fail('init needs a new directory');const dest = path.resolve(root,positionals[0]);
      result = values['from-v1'] ? await migrate(path.resolve(root,values['from-v1']),dest,{flatten:values.flatten,archive:values['archive-v1']}) : values.template ? await initTemplate(dest,JSON.parse(await fs.readFile(path.resolve(root,values.template),'utf8'))) : await init(dest);
    }
  } else if (command === 'revise') {
    if (positionals.length) fail('Unexpected arguments');
    if (values.proposal !== undefined) {
      if (values.apply !== undefined || values.changes !== undefined || !values.proposal.endsWith('.json')) {
        fail('Use revise --proposal file.json on its own');
      }
      result = revisionReport(await readJSON(root, values.proposal));
    } else {
      if (!values.changes) fail('Use revise --changes edits.json [--apply previewId]');
      result = await revise(root, values.changes, values.apply);
    }
  } else if (command === 'note') {
    if ([values.pack,values.import,positionals.length>0].filter(Boolean).length !== 1) fail('Choose note text, --pack or --import');
    let target = root;
    if (values.global) { target = tasteHome(); await fs.mkdir(target,{recursive:true}); }
    if (values.pack) { await fs.writeFile(path.resolve(root,values.pack),json(await pack(target)),{flag:'wx',mode:0o600}); result = {exported:true}; }
    else if (values.import) {
      const data = JSON.parse(await fs.readFile(path.resolve(root,values.import),'utf8'));
      result = await locked(target,()=>importPack(target,data));
    }
    else { if(positionals.length !== 1) fail('Quote the note text'); result = await locked(target,()=>addNote(target,positionals[0],values.group)); }
  } else if (command === 'plugin') {
    const [sub,value] = positionals;
    if(sub!=='guide'&&sub!=='story'&&('seconds' in values||'private-guide' in values))fail('Guidance options require plugin guide');
    if(sub!=='story'&&('request' in values||'entry' in values||'brief' in values))fail('Story options require plugin story');
    if (sub === 'guide') {
      const [operation,request]=positionals.slice(1);
      const allowed=operation==='select'?['private-guide']:operation==='preview'?['seconds']:[];
      if(Object.keys(values).some(k=>!['project','json',...allowed].includes(k)))fail('Unsupported guide option');
      const guide=await import('./guidance.mjs');
      if(operation==='inspect'&&positionals.length===2)result=await guide.inspectGuidance(root);
      else if(operation==='select'&&positionals.length===3)result=await guide.selectGuidance(root,request,{privateGuide:values['private-guide']?path.resolve(values['private-guide']):undefined});
      else if(operation==='preview'&&positionals.length===2)result=await guide.previewGuidance(root,values.seconds===undefined?3:Number(values.seconds));
      else if(operation==='review'&&[2,3].includes(positionals.length))result=await guide.reviewGuidance(root,request);
      else fail('Use plugin guide inspect | select assets/choice.json | preview | review [assets/observations.json]');
    } else if (sub === 'story') {
      const [operation, file] = positionals.slice(1);
      const story = await import('./story.mjs');
      const allowed = operation === 'consult' ? ['seconds', 'request', 'entry', 'output', 'brief'] : [];
      if (Object.keys(values).some(key => !['project', 'json', ...allowed].includes(key))) fail('Unsupported story option');
      if (operation === 'consult' && positionals.length === 2) result = await story.consult({ request: values.request, seconds: values.seconds, entry: values.entry, output: values.output, brief: values.brief, root });
      else if (operation === 'check' && positionals.length === 3) result = await story.checkStoryFile(root, file);
      else if (operation === 'bind' && positionals.length === 3) result = await story.bindStory(root, file);
      else fail('Use plugin story consult --request "..." [--seconds N] [--entry idea|script|material|decided] [--brief] [--output file.json] | check file.json | bind file.json');
    } else if (sub === 'list' && positionals.length === 1) {
      const registry = await readJSON(root,'.tsugite/plugins.json',{});
      result = await Promise.all(['local',...Object.keys(registry)].map(async id => (await plugin(root,id)).manifest));
    } else if (sub === 'new' && positionals.length === 2 && values.id) result = await newPlugin(path.resolve(root,value),values.id);
    else if (sub === 'add' && positionals.length === 2) {
      if(value.startsWith('npm:'))result=await locked(root,()=>acquireNpm(root,value.slice(4)));
      else if(value.endsWith('.tgz'))result=await locked(root,()=>addArchive(root,path.resolve(root,value)));
      else {const source=!value.includes('/')&&!value.includes('\\')?await bundledPlugin(value):null;result=await locked(root,()=>addPlugin(root,source??path.resolve(root,value)));}
    }
    else if(sub==='skill'&&positionals.length===1&&values.to)result=await installSkill(path.resolve(root,values.to));
    else if(sub==='knowledge'&&positionals.length===2)result=await addKnowledge(root,/^[a-z][a-z0-9-]{0,63}$/.test(value)?value:path.resolve(root,value));
    else if(sub==='analyze'&&positionals.length===3)result=await analyze(root,value,positionals[2],{mock:values.mock,model:values.model,output:values.output});
    else fail('Use plugin list | new | add | skill --to directory | analyze id assets/input [--mock]');
  } else {
    if (positionals.length) fail('Unexpected positional arguments');
    result = await dispatch(command === 'check' && values.status ? 'status' : command,[],root);
  }
  if (command === 'plan' && !values['no-review']) {
    const port = values.port === undefined ? 0 : Number(values.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) fail('Invalid port');
    const page = await review(root,{port, lang: extracted.lang});
    process.stdout.write(json({ok:true,...result,url:page.url,opened:Boolean(values.open)}));
    if (values.open) browser.open(page.url);
    else process.stderr.write(t('cli.path_notice', { url: page.url }, language));
    const close = () => { page.server.close(); page.server.closeAllConnections(); };
    process.once('SIGINT',close); process.once('SIGTERM',close);
    return page;
  }
  process.stdout.write(json({ok:result?.ok !== false,result}));
  if (result?.ok === false) process.exitCode=1;
}
