import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';

const rootDir = process.cwd();
const contractsDir = path.join(rootDir, 'contracts');

function findImports(importPath) {
  const normalized = importPath.replace(/^\.\//, '');
  const candidate = path.join(contractsDir, normalized);
  if (fs.existsSync(candidate)) {
    return { contents: fs.readFileSync(candidate, 'utf8') };
  }
  return { error: `Import not found: ${importPath}` };
}

const sources = {
  'ChronoPulseReactive.sol': {
    content: fs.readFileSync(path.join(contractsDir, 'ChronoPulseReactive.sol'), 'utf8'),
  },
  'ChronoPulseVault.sol': {
    content: fs.readFileSync(path.join(contractsDir, 'ChronoPulseVault.sol'), 'utf8'),
  },
};

const input = {
  language: 'Solidity',
  sources,
  settings: {
    viaIR: true,
    optimizer: { enabled: true, runs: 200 },
    outputSelection: {
      '*': {
        '*': ['abi', 'evm.bytecode.object', 'metadata'],
      },
    },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));

const errors = output.errors || [];
let hasFatal = false;
for (const err of errors) {
  if (err.severity === 'error') hasFatal = true;
  console.error(err.formattedMessage);
}

if (hasFatal) {
  process.exit(1);
}

for (const [fileName, fileContracts] of Object.entries(output.contracts || {})) {
  for (const [contractName, artifact] of Object.entries(fileContracts)) {
    const bytecodeLen = (artifact.evm?.bytecode?.object?.length || 0) / 2;
    const abiCount = artifact.abi?.length || 0;
    console.log(`COMPILED ${fileName}:${contractName} | abiEntries=${abiCount} | bytecodeBytes=${bytecodeLen}`);
  }
}
