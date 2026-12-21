/* BlueMolDraft — opt-in PubChem / Reaxys database lookup (strictly off until user allows, matching BlueMolecule).
 * Dual Browser + Node.js module attaching to BD.fetchdb.
 */
(function (root) {
  'use strict';
  const BD = root.BD = root.BD || {};
  const PREF_KEY = 'bluedraft.downloads.allow';

  function isAllowed() {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(PREF_KEY) === '1';
    } catch (e) { return false; }
  }

  function setAllowed(v) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(PREF_KEY, v ? '1' : '0');
    } catch (e) { /* ignore */ }
  }

  function pubchemSearchUrl(smiles) {
    return 'https://pubchem.ncbi.nlm.nih.gov/#query=' + encodeURIComponent(String(smiles || ''));
  }

  function reaxysSearchUrl(smiles) {
    return 'https://www.reaxys.com/#/search/quick?query=' + encodeURIComponent(String(smiles || ''));
  }

  async function fetchPubChemByName(query) {
    if (!isAllowed()) throw new Error('PubChem is not allowed: tick "Allow PubChem network" in the Build panel first.');
    const q = String(query || '').trim();
    if (!q) throw new Error('Enter a compound name or PubChem CID');
    const byCid = /^\d+$/.test(q);
    const url = byCid
      ? `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${q}/property/CanonicalSMILES,IUPACName/JSON`
      : `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(q)}/property/CanonicalSMILES,IUPACName/JSON`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`PubChem returned HTTP ${resp.status}`);
    const data = await resp.json();
    const prop = data && data.PropertyTable && data.PropertyTable.Properties && data.PropertyTable.Properties[0];
    const smi = prop && (prop.CanonicalSMILES || prop.ConnectivitySMILES || prop.IsomericSMILES);
    if (!smi) throw new Error('Compound found in PubChem without SMILES');
    const mol = BD.engine.parseSmiles(smi);
    mol.title = prop.IUPACName || q;
    return { mol, cid: prop.CID, iupac: prop.IUPACName, smiles: smi };
  }

  BD.fetchdb = {
    isAllowed,
    setAllowed,
    pubchemSearchUrl,
    reaxysSearchUrl,
    fetchPubChemByName
  };
})(typeof window !== 'undefined' ? window : globalThis);
