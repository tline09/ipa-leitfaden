/**
 * app.js – Logik der Webseite «Leitfaden für Prüfungsexpert:innen – IPA ICT-Berufe, Kanton Bern».
 *
 * AUFBAU
 *   Ein einziges Skript ohne Bibliotheken, gekapselt in einer Funktion (IIFE), damit keine globalen
 *   Namen entstehen. src/build_html.py bettet es in die HTML-Datei ein und ersetzt die Platzhalter
 *   «MIGRATE», «VERSION» usw. Die Seite läuft offline; die Sicherheitsrichtlinie (CSP) erlaubt
 *   keine Anfragen ins Internet.
 *
 * DATENMODELL (localStorage, nur in diesem Browser)
 *   ipa-leitfaden-v1        Hauptzustand «state»:
 *     profiles  [{id,name}]                IPAs, nur Kürzel, keine Namen von Kandidat:innen
 *     active    string                     Kennung der aktiven IPA
 *     checks    {ipa: {c001: true, …}}     Häkchen; c001–c127 sind feste Nummern (assets/checklist-ids.json)
 *     meta      {ipa: {start,end,half,pres,days,roles,beruf,color,closed}}   siehe newMeta()
 *     time      {ipa: [{date,task,min,travel,chf,km,note}]}                 Zeiterfassung
 *     changes, firstChange, lastBackup     Zähler für den Hinweis «Sicherung fällig»
 *   ipa-leitfaden-timer     Zustand des Präsentations-Timers (übersteht Neuladen)
 *   ipa-leitfaden-ansicht / -einfuehrung / -darstellung / -reiter   Anzeige-Einstellungen
 *   Alles lässt sich als JSON sichern und mit Prüfung aller Werte wieder laden.
 *
 * ABLAUF
 *   Start:     load() → Migration alter Kennungen → renderProfiles() → applyChecks() → loadPlanner()
 *   Änderung:  Ereignis → state ändern → save() → betroffene render…()-Funktion
 *   Zentral:   applyRoles() (was gilt für Rolle und Beruf) und renderPlan() (alles, was von Daten abhängt)
 *
 * KONVENTIONEN
 *   – $(id) ist document.getElementById.
 *   – Text aus Eingaben nie per innerHTML einsetzen: textContent oder esc() verwenden.
 *   – Sichtbarkeit über das Attribut hidden; eine CSS-Regel sorgt dafür, dass hidden immer gewinnt.
 *   – Oberflächentexte auf Deutsch (Schweiz), du-Form; Textvorlagen an Betriebe in der Sie-Form.
 *   – Berufsabhängiges nur über BERUFE, RULES, PH_INF/PH_EDB/PH_MED, MED_TPL und data-beruf im HTML, nie verstreut.
 *   – Jede benannte Funktion hat eine Beschreibung (JSDoc); der Test «Dokumentation» prüft das.
 *
 * INHALT (Bereiche, jeweils mit «// ---------- Titel ----------» markiert)
 *   Speicher · Rollen und Berufe · IPAs, Farben und Häkchen · Termine · Sicherung · Drucken ·
 *   Nachschlageteile · Handy-Menü · Übersicht · Rückmeldung zur Validierung · Präsentations-Timer ·
 *   Zeiterfassung · Zurücksetzen · Stand drucken · Zeitfenster · Nach oben · Abkürzungen · Suche ·
 *   Abschliessen · Einführung · Darstellung · Reiter · Beispiele · Textvorlagen · Tabellen ·
 *   Beruf · IPA-Leiste · Kalenderdatei
 */
(function(){
  // ---------- Speicher ----------
  var KEY='ipa-leitfaden-v1', mem=null, canStore=true;
  /**
   * Liest den gespeicherten Zustand aus localStorage.
   * @returns {Object|null} Zustand oder null, wenn nichts gespeichert ist oder der Speicher blockiert ist (setzt dann canStore=false).
   */
  function load(){
    try{var s=localStorage.getItem(KEY); if(s) return JSON.parse(s);}catch(e){canStore=false;}
    return null;
  }
  /**
   * Speichert den Zustand und zählt die Änderungen seit der letzten Sicherung (für den Hinweis «Sicherung fällig»).
   */
  function save(){
    if(!state.changes) state.firstChange=new Date().toISOString();
    state.changes=(state.changes||0)+1; if(typeof renderBackup==='function') renderBackup();
    if(typeof markChanged==='function') markChanged();
    if(!canStore) return;
    try{localStorage.setItem(KEY, JSON.stringify(state));}catch(e){canStore=false; warn();}
    if(typeof ghSoon==='function') ghSoon();
  }
  /**
   * Blendet den Hinweis ein, wenn der Browser nicht speichern kann (z. B. privater Modus mit blockiertem Speicher).
   */
  function warn(){document.getElementById('storageWarn').style.display=canStore?'none':'block';}
  var state=load()||{profiles:[{id:'p1',name:'IPA 1'}],active:'p1',checks:{p1:{}}};
  // alte Kennungen (Version 1.2) auf feste Nummern umstellen
  var MIGRATE={{MIGRATE}};
  (function(){ var changed=false; Object.keys(state.checks||{}).forEach(function(pid){ var c=state.checks[pid], n={}; Object.keys(c).forEach(function(k){ if(MIGRATE[k]){ n[MIGRATE[k]]=c[k]; changed=true; } else n[k]=c[k]; }); state.checks[pid]=n; }); if(changed){ try{localStorage.setItem(KEY,JSON.stringify(state));}catch(e){} } })();
  if(!state.profiles.length){state.profiles=[{id:'p1',name:'IPA 1'}];state.active='p1';}
  try{localStorage.setItem(KEY+'-test','1');localStorage.removeItem(KEY+'-test');}catch(e){canStore=false;}
  warn();

  var boxes=[].slice.call(document.querySelectorAll('.checklist input[type=checkbox]'));
  var sel=document.getElementById('profile');
  document.querySelectorAll('section.sec .sec-tools').forEach(function(tl){ var n=document.createElement('p'); n.className='role-note'; n.hidden=true; tl.parentNode.insertBefore(n,tl.nextSibling); });
  // ---------- Rollen und Berufe ----------
  /**
   * Gilt ein Checklistenpunkt für die aktive IPA (Rolle und Beruf)?
   * @param {HTMLInputElement} b Kontrollkästchen des Punkts
   * @returns {boolean}
   */
  function rel(b){ return !b.closest('li').classList.contains('role-hidden'); }
  // Beide Berufe zeigen (mit «Informatik:»/«EDB:»): nur mit «?alle-berufe» in der Adresse, z. B. für das PDF.
  // Sonst gilt immer der Beruf der aktiven IPA (ohne Wahl: Informatik Plattformentwicklung).
  var showAll=/alle-berufe/.test(location.search);
  // Berufe. aktiv:false blendet einen Beruf aus (Auswahl, Hinweise); Code und Regeln bleiben, Reaktivieren: aktiv:true und Knopf in template.html ohne hidden
  var BERUFE={'inf-pe':{name:'Informatiker:in EFZ Plattformentwicklung',kurz:'Informatik PE',inhalte:true,aktiv:true},
              'inf-ae':{name:'Informatiker:in EFZ Applikationsentwicklung',kurz:'Informatik AE',inhalte:true,aktiv:false},
              mm:{name:'Mediamatiker:in EFZ',kurz:'Mediamatik',inhalte:true,aktiv:false,ref:'med-eckdaten-und-ablauf',refTitle:'MED: Eckdaten und Ablauf',refLink:'Zu den Mediamatik-Vorgaben',
                  note:'Für Mediamatik gelten eigene Fristen, Kriterien und Inhalte (IPA-Handbuch Mediamatik 2027).'},
              edb:{name:'Entwickler:in digitales Business EFZ',kurz:'EDB',inhalte:true,aktiv:true,
                   titles:{'schritt-4-zweitbesuch':'Zwischenbesuch'}}};   // titles: andere Schrittnamen für diesen Beruf
  // Fristen und Abläufe je Beruf (Informatik: Ausführungsbestimmungen Bern; EDB: IPA-Handbuch EDB Bern 2026/27, Infoanlass 15.10.2026,
  // Prüfungsbedingungen EDB 8.12.2026; Abrechnung nach PEX-Richtlinien V2 Bern; Mediamatik: IPA-Handbuch Mediamatik 2027)
  // vfCal: Frist der vF in Kalendertagen; presWork: Präsentationsfenster in Arbeitstagen; abrMonthly (derzeit nicht genutzt): Abrechnung bis Monatsende
  var RULES={inf:{erst:2,z1:5,z2:8,vf:5,p1:7,p2:14,presWork:true,erstRule:'1. oder 2. IPA-Tag, online (vor Ort, wenn in den Bemerkungen gewünscht)',zRule:'5. bis 8. IPA-Tag, online, mit vF',zLabel:'Zweitbesuch, online',zWin:'5.–8. IPA-Tag',
                  presRule:'7 bis 14 Arbeitstage nach der Abgabe',presDesc:'Präsentation, Demo und Fachgespräch, höchstens 60 Minuten'},
             edb:{erst:3,z1:6,z2:9,vf:7,vfCal:true,p1:7,p2:14,erstRule:'online, 1. bis 3. IPA-Tag, rund 1 Stunde; die Kandidat:in organisiert und moderiert',zRule:'6. bis 9. IPA-Tag, spätestens am 9.; organisiert von der Kandidat:in',zLabel:'Zwischenbesuch',zWin:'6.–9. IPA-Tag',
                  presRule:'1 bis 2 Wochen nach der Abgabe',presDesc:'Präsentation 15–20 Minuten und Fachgespräch 30–40 Minuten, zusammen höchstens 60 Minuten'},
             // Mediamatik: kein fester Zweitbesuch; vF bewertet «innerhalb von 7 Tagen» (Kalendertage); alle IPAs bis 10. Juni
             mm:{erst:3,z1:null,z2:null,vf:7,vfCal:true,p1:7,p2:21,lastJune10:true,erstRule:'in den ersten drei IPA-Tagen, höchstens 1 Stunde (Termin vor IPA-Start festlegen)',
                 zRule:'kein fester Zweitbesuch; die HEX kann bei Bedarf unangekündigt ein zweites Mal vorbeikommen',zLabel:'Zweiter Besuch',zWin:'',
                 presRule:'1 bis 3 Wochen nach der Abgabe, spätestens am 10. Juni',presDesc:'Präsentation 15–20 Minuten und Fachgespräch mit 4 Themenkomplexen, zusammen höchstens 60 Minuten, vor Ort im Lehrbetrieb'}};
  /**
   * Fristen und Abläufe für einen Beruf (Informatik, EDB oder Mediamatik).
   * @param {string} b Berufsschlüssel (inf-pe, inf-ae, mm, edb)
   * @returns {Object} Eintrag aus RULES
   */
  function rulesFor(b){ return RULES[b==='edb'?'edb':b==='mm'?'mm':'inf']; }
  /**
   * Vereinheitlicht einen gespeicherten Berufsschlüssel; ältere Sicherungen kennen nur «inf».
   * @param {string} b
   * @returns {string} gültiger Schlüssel, Standard inf-pe
   */
  function normBeruf(b){ return b==='inf'?'inf-pe':(BERUFE[b]?b:'inf-pe'); }
  /**
   * Beruf der aktiven IPA (für Berechnungen; solange nichts gewählt ist: Plattformentwicklung).
   * @returns {string}
   */
  function myBeruf(){ return normBeruf(meta().beruf); }
  /**
   * Kurzbezeichnung des Berufs für Leiste, Banner, Übersicht und Druck.
   * @param {Object} [m] Metadaten einer IPA, Standard: aktive IPA
   * @returns {string} z. B. «Informatik PE» oder «Beruf offen»
   */
  function berufKurz(m){ m=m||meta(); return m.beruf?BERUFE[normBeruf(m.beruf)].kurz:'Beruf offen'; }
  /**
   * Gilt ein Punkt für den Beruf? Berücksichtigt data-beruf am Punkt selbst und am Abschnitt.
   * @param {HTMLElement} li Listeneintrag
   * @param {?string} b Berufsschlüssel; leer = noch kein Beruf gewählt (alles gilt)
   * @returns {boolean}
   */
  function berufOk(li,b){ if(!b) return true; var s=li.closest('[data-beruf]'); return !s||s.getAttribute('data-beruf').split(' ').indexOf(b)>-1; }
  /**
   * Lesbarer Name für eine Liste von Berufsschlüsseln.
   * @param {string} list z. B. «inf-pe inf-ae»
   * @returns {string} z. B. «Informatiker:in EFZ»
   */
  function berufLabel(list){ var l=list.split(' '); return (l.length===2&&l.indexOf('inf-pe')>-1&&l.indexOf('inf-ae')>-1)?'Informatiker:in EFZ':l.map(function(k){return BERUFE[k].name;}).join(' und '); }
  /**
   * Gewählte Rollen der aktiven IPA.
   * @returns {string[]} Teilmenge von VEX, HEX, NEX; leer = alle
   */
  function myRoles(){ var r=meta().roles; return Array.isArray(r)?r:[]; }
  /**
   * Rollen als Text für Anzeigen, z. B. «HEX / NEX».
   * @returns {string}
   */
  function rolesText(){ return myRoles().join(' / ')||'alle Rollen'; }
  var ROW_ROLES={start:['HEX'],erst:['HEX','NEX'],zweit:['HEX'],abgabe:['HEX','NEX'],vf:['HEX','NEX'],pres:['HEX','NEX']};
  /**
   * Gilt ein Termin (Zeile der Terminliste) für die eigenen Rollen?
   * @param {{k:string}} r Terminzeile
   * @returns {boolean}
   */
  function relRow(r){ var m=myRoles(), rr=ROW_ROLES[r.k]; return !m.length||!rr||rr.some(function(x){return m.indexOf(x)>-1;}); }
  /**
   * Blendet Punkte anderer Rollen und Berufe aus, markiert die Rollenspalte der Matrix und aktualisiert Zähler, Hinweise und Zeiterfassung.
   */
  function applyRoles(){
    var r=myRoles();
    document.querySelectorAll('.checklist li[data-roles]').forEach(function(li){
      var rs=li.dataset.roles.split(' ');
      li.classList.toggle('role-hidden', (r.length>0 && !rs.some(function(x){return r.indexOf(x)>-1;})) || !berufOk(li,showAll?null:myBeruf()));
    });
    [].forEach.call(document.querySelectorAll('#roles input'),function(i){ i.checked=r.indexOf(i.value)>-1; });
    renderBeruf();
    if(typeof cockpitState==='function'&&document.getElementById('ipaBarMeta')) cockpitState();
    document.querySelectorAll('table.wide').forEach(function(tb){
      var heads=[].map.call(tb.querySelectorAll('thead th'),function(th){return th.textContent.trim();});
      tb.querySelectorAll('tr').forEach(function(tr){ [].forEach.call(tr.children,function(c,i){ c.classList.toggle('role-col', r.indexOf(heads[i])>-1); }); });
    });
    if(document.getElementById('tList')) renderTimes();
    updateProgress();
  }

  // ---------- IPAs, Farben und Häkchen ----------
  /**
   * Häkchen der aktiven IPA (legt das Objekt bei Bedarf an).
   * @returns {Object<string,boolean>} Nummer des Punkts → erledigt
   */
  function checks(){ if(!state.checks[state.active]) state.checks[state.active]={}; return state.checks[state.active]; }

  /**
   * Ist eine IPA abgeschlossen?
   * @param {string} pid
   * @returns {boolean}
   */
  function isClosed(pid){ var m=(state.meta||{})[pid]; return !!(m&&m.closed); }
  /**
   * Standardwerte einer neuen IPA. Einzige Stelle, an der diese Werte festgelegt sind.
   * @returns {Object}
   */
  function newMeta(){ return {start:'',end:'',half:'full',pres:'',days:[1,2,3,4,5],roles:[],beruf:''}; }
  // Farbe pro IPA: gespeicherte Farbe, sonst die erste freie in Reihenfolge der IPAs
  var IPA_COLORS=['#11767B','#B5572A','#6A4FB3','#2F7D4F','#B03A6F','#2F6DB3','#8A6D00','#5E6B73'];
  /**
   * Ordnet jeder IPA eine Farbe zu: gespeicherte Farbe, sonst die erste freie in Reihenfolge der IPAs.
   * @returns {Object<string,number>} IPA-Kennung → Index in IPA_COLORS
   */
  function ipaColors(){ state.meta=state.meta||{}; var used={}, map={};
    state.profiles.forEach(function(p){ var m=state.meta[p.id]; if(m&&typeof m.color==='number'&&!used[m.color]){ used[m.color]=1; map[p.id]=m.color; } });
    state.profiles.forEach(function(p){ if(map[p.id]==null){ var c=0; while(used[c]&&c<IPA_COLORS.length-1) c++; used[c]=1; map[p.id]=c; state.meta[p.id]=state.meta[p.id]||newMeta(); state.meta[p.id].color=c; } });
    return map; }
  /**
   * Farbe einer IPA als CSS-Wert.
   * @param {string} pid
   * @returns {string}
   */
  function colorOf(pid){ return IPA_COLORS[ipaColors()[pid]||0]; }
  /**
   * Füllt die IPA-Auswahl (offene, darunter abgeschlossene) und setzt die Farbe der aktiven IPA (--ipa-color).
   */
  function renderProfiles(){
    sel.innerHTML='';
    /**
     * Hängt eine IPA als <option> an.
     * @param {{id:string,name:string}} p
     * @param {HTMLElement} parent select oder optgroup
     */
    function opt(p,parent){ var o=document.createElement('option'); o.value=p.id; o.textContent=p.name; if(p.id===state.active) o.selected=true; parent.appendChild(o); }
    state.profiles.filter(function(p){return !isClosed(p.id);}).forEach(function(p){ opt(p,sel); });
    var closed=state.profiles.filter(function(p){return isClosed(p.id);});
    if(closed.length){ var g=document.createElement('optgroup'); g.label='Abgeschlossen'; closed.forEach(function(p){ opt(p,g); }); sel.appendChild(g); }
    document.documentElement.style.setProperty('--ipa-color',colorOf(state.active));
  }
  /** Überträgt die gespeicherten Häkchen der aktiven IPA auf die Kontrollkästchen. */
  function applyChecks(){
    var c=checks();
    boxes.forEach(function(b){b.checked=!!c[b.dataset.id]; b.closest('li').classList.toggle('is-done',b.checked);});
    updateProgress();
  }
  /** Aktualisiert Fortschritt (Leiste), Zähler pro Abschnitt und Navigation sowie «Alles erledigt». */
  function updateProgress(){
    var vis=boxes.filter(rel), total=vis.length, done=vis.filter(function(b){return b.checked;}).length;
    document.getElementById('overallText').textContent=done+' von '+total;
    var pct=total?Math.round(done/total*100):0;
    var bar=document.getElementById('overallBar'); bar.firstElementChild.style.width=pct+'%'; bar.setAttribute('aria-valuenow',pct);
    document.querySelectorAll('section.sec').forEach(function(sec){
      var all=sec.querySelectorAll('.checklist input'), bs=[].filter.call(all,rel); var link=document.querySelector('[data-nav="'+sec.id+'"]');
      var prog=document.querySelector('[data-prog="'+sec.id+'"]'); var cnt=sec.querySelector('.sec-count');
      if(!all.length){ if(prog) prog.textContent=''; return; }
      var own=[].filter.call(all,function(b){ return berufOk(b.closest('li'),showAll?null:myBeruf()); });   // Punkte anderer Berufe zählen nicht als «andere Rollen»
      var note=sec.querySelector('.role-note'), hid=own.length-bs.length;
      if(note){
        note.hidden=!hid; note.className='role-note'+(hid&&!bs.length?' none':'');
        note.textContent=!bs.length?('In diesem Abschnitt hast du als '+rolesText()+' keine Aufgaben.'):(hid+(hid===1?' Punkt betrifft andere Rollen und ist':' Punkte betreffen andere Rollen und sind')+' ausgeblendet.');
      }
      if(!bs.length){ if(prog) prog.textContent='–'; if(cnt){cnt.textContent='Keine Aufgaben für deine Rolle'; cnt.classList.remove('done');} if(link) link.classList.remove('complete'); return; }
      var d=[].filter.call(bs,function(b){return b.checked;}).length;
      var txt=d+'/'+bs.length;
      if(prog) prog.textContent=txt;
      if(cnt){cnt.textContent=d+' von '+bs.length+' erledigt'; cnt.classList.toggle('done',d===bs.length);}
      if(link) link.classList.toggle('complete',d===bs.length);
    });
    if(document.getElementById('fbList')) renderFeedback();
    document.querySelectorAll('.checklist').forEach(function(ul){ var lis=[].filter.call(ul.children,function(li){return !li.classList.contains('role-hidden');}); ul.classList.toggle('all-done',lis.length>0&&lis.every(function(li){return li.classList.contains('is-done');})); });
  }
  boxes.forEach(function(b){
    b.addEventListener('change',function(){
      var c=checks(); if(b.checked) c[b.dataset.id]=true; else delete c[b.dataset.id];
      b.closest('li').classList.toggle('is-done',b.checked); save(); updateProgress();
    });
  });
  document.querySelectorAll('[data-reset]').forEach(function(btn){
    btn.addEventListener('click',function(){
      var sec=document.getElementById(btn.dataset.reset), c=checks();
      if(!confirm('Alle Häkchen in diesem Abschnitt für «'+currentName()+'» entfernen?')) return;
      sec.querySelectorAll('.checklist input').forEach(function(b){delete c[b.dataset.id];});
      save(); applyChecks();
    });
  });
  /**
   * Kürzel der aktiven IPA.
   * @returns {string}
   */
  function currentName(){var p=state.profiles.filter(function(p){return p.id===state.active;})[0];return p?p.name:'';}
  sel.addEventListener('change',function(){state.active=sel.value;save();applyChecks();renderProfiles();});
  document.getElementById('addProfile').addEventListener('click',function(){
    var n=prompt('Kürzel für die neue IPA (keine Namen):','IPA '+(state.profiles.length+1)); if(!n) return;
    var id='p'+Date.now(); state.profiles.push({id:id,name:n.trim().slice(0,40)}); state.checks[id]={}; state.active=id;
    save(); renderProfiles(); applyChecks();
  });
  document.getElementById('renameProfile').addEventListener('click',function(){
    var p=state.profiles.filter(function(p){return p.id===state.active;})[0]; var n=prompt('Neues Kürzel:',p.name); if(!n) return;
    p.name=n.trim().slice(0,40); save(); renderProfiles();
  });
  document.getElementById('deleteProfile').addEventListener('click',function(){
    if(state.profiles.length<2){ if(confirm('Alle Häkchen von «'+currentName()+'» löschen?')){state.checks[state.active]={};save();applyChecks();} return; }
    var gone=currentName();
    if(!confirm('Achtung: «'+gone+'» mit allen Häkchen, Terminen und Zeiten löschen?')) return;
    var snapshot=JSON.stringify(state);
    delete state.checks[state.active]; if(state.time) delete state.time[state.active]; if(state.meta) delete state.meta[state.active];
    state.profiles=state.profiles.filter(function(p){return p.id!==state.active;});
    state.active=state.profiles[0].id; save(); renderProfiles(); applyChecks();
    // 15 Sekunden lang rückgängig machen
    var msg=document.getElementById('resetMsg'); msg.textContent='«'+gone+'» gelöscht. ';
    var u=document.createElement('button'); u.type='button'; u.className='undo-btn'; u.textContent='Rückgängig'; msg.appendChild(u);
    u.addEventListener('click',function(){ state=JSON.parse(snapshot); save(); renderProfiles(); applyChecks(); loadPlanner(); msg.textContent='Wiederhergestellt.'; setTimeout(function(){ if(msg.textContent==='Wiederhergestellt.') msg.textContent=''; },3000); });
    setTimeout(function(){ if(msg.contains(u)) msg.textContent=''; },15000);
  });
  // «Erledigte ausblenden»: ein Schalter pro Schritt, gilt für die ganze Seite, bleibt gespeichert
  var UIKEY='ipa-leitfaden-ansicht', hideDone=false;
  try{ hideDone=localStorage.getItem(UIKEY)==='erledigte-aus'; }catch(e){}
  document.querySelectorAll('section.sec .sec-tools').forEach(function(tl){
    var l=document.createElement('label'); l.className='switch';
    l.innerHTML='<input type="checkbox" class="hide-done"><span class="sw" aria-hidden="true"></span><span>Erledigte ausblenden</span>';
    tl.insertBefore(l,tl.children[1]||null); });
  /**
   * Schaltet «Erledigte ausblenden» seitenweit und merkt sich die Wahl.
   * @param {boolean} on
   */
  function setHideDone(on){ hideDone=on; document.body.classList.toggle('only-open',on);
    document.querySelectorAll('.hide-done').forEach(function(i){ i.checked=on; });
    try{ localStorage.setItem(UIKEY,on?'erledigte-aus':'alle'); }catch(e){} }
  document.querySelectorAll('.hide-done').forEach(function(i){ i.addEventListener('change',function(){ setHideDone(i.checked); }); });
  setHideDone(hideDone);
  document.getElementById('printBtn').addEventListener('click',function(){window.print();});

  // aktiven Abschnitt in der Navigation markieren
  if('IntersectionObserver' in window){
    var links={}; document.querySelectorAll('[data-nav]').forEach(function(a){links[a.dataset.nav]=a;});
    var io=new IntersectionObserver(function(es){
      es.forEach(function(e){ if(e.isIntersecting){ Object.keys(links).forEach(function(k){links[k].classList.remove('active');}); if(links[e.target.id]) links[e.target.id].classList.add('active'); } });
    },{rootMargin:'-20% 0px -70% 0px'});
    document.querySelectorAll('section.sec').forEach(function(s){io.observe(s);});
  }
  // ---------- Termine ----------
  var $=function(id){return document.getElementById(id);};
  var fmt=new Intl.DateTimeFormat('de-CH',{weekday:'short',day:'numeric',month:'numeric',year:'numeric'});
  /**
   * Wandelt «JJJJ-MM-TT» in ein lokales Datum um (ohne Zeitzonenverschiebung).
   * @param {string} s
   * @returns {Date|null}
   */
  function parse(s){ if(!s) return null; var p=s.split('-'); return new Date(+p[0],+p[1]-1,+p[2]); }
  /**
   * Addiert Kalendertage.
   * @param {Date} d
   * @param {number} n
   * @returns {Date}
   */
  function addDays(d,n){ var x=new Date(d); x.setDate(x.getDate()+n); return x; }
  /**
   * Formatiert ein Datum für die Anzeige, z. B. «Mi., 7.10.2026».
   * @param {Date} d
   * @returns {string}
   */
  function f(d){ return fmt.format(d); }
  /**
   * Heutiges Datum, 0:00 Uhr.
   * @returns {Date}
   */
  function today0(){ var d=new Date(); d.setHours(0,0,0,0); return d; }
  /**
   * Metadaten der aktiven IPA (Daten, Rolle, Beruf …); legt sie bei Bedarf mit newMeta() an.
   * @returns {Object}
   */
  function meta(){ state.meta=state.meta||{}; if(!state.meta[state.active]) state.meta[state.active]=newMeta(); return state.meta[state.active]; }
  /**
   * n-ter IPA-Tag ab Start, gezählt nur an den gewählten Wochentagen.
   * @param {Date} start erster IPA-Tag
   * @param {number[]} days Wochentage (1 = Montag)
   * @param {number} n
   * @returns {Date}
   */
  function nthIpaDay(start,days,n){ var d=new Date(start),c=0,guard=0; while(guard++<400){ if(days.indexOf(d.getDay())>-1||c===0&&+d===+start){ c++; if(c===n) return new Date(d);} d=addDays(d,1);} return null; }
  /**
   * Addiert Arbeitstage (Montag bis Freitag); Feiertage werden nicht berücksichtigt.
   * @param {Date} d
   * @param {number} n
   * @returns {Date}
   */
  function addWorkdays(d,n){ var x=new Date(d),c=0; while(c<n){ x=addDays(x,1); if(x.getDay()>0&&x.getDay()<6) c++; } return x; }
  /**
   * Offene, relevante Punkte eines Abschnitts.
   * @param {string} sid Abschnitts-ID
   * @returns {number}
   */
  function openCount(sid){ var s=document.getElementById(sid); if(!s) return 0; return [].filter.call(s.querySelectorAll('.checklist input'),function(b){return rel(b)&&!b.checked;}).length; }
  /**
   * Relevante Punkte eines Abschnitts (für Rolle und Beruf).
   * @param {string} sid
   * @returns {number}
   */
  function relCount(sid){ var s=document.getElementById(sid); if(!s) return 0; return [].filter.call(s.querySelectorAll('.checklist input'),rel).length; }
  var S={0:'schritt-0-vorbereitung',1:'schritt-1-validierung',2:'schritt-2-kontakt-und-termine',3:'schritt-3-erstbesuch',4:'schritt-4-zweitbesuch',5:'schritt-5-dokumentation-lesen-und-vorbereiten',6:'schritt-6-praesentation-bewertung-feedback',7:'schritt-7-abrechnung-und-abschluss'};
  /** Füllt die Felder im Reiter «Termine» aus den Metadaten der aktiven IPA. */
  function loadPlanner(){ var m=meta(); $('pStart').value=m.start; $('pEnd').value=m.end; $('pHalf').value=m.half; $('pPres').value=m.pres||'';
    [].forEach.call(document.querySelectorAll('#pDays input'),function(i){i.checked=m.days.indexOf(+i.value)>-1;}); applyRoles(); renderPlan(); }
  [].forEach.call(document.querySelectorAll('#roles input'),function(i){ i.addEventListener('change',function(){
    meta().roles=[].filter.call(document.querySelectorAll('#roles input'),function(x){return x.checked;}).map(function(x){return x.value;});
    save(); applyRoles(); renderPlan(); }); });
  /** Liest die Felder im Reiter «Termine» in die Metadaten zurück. */
  function readPlanner(){ var m=meta(); m.start=$('pStart').value; m.end=$('pEnd').value; m.half=$('pHalf').value; m.pres=$('pPres').value;
    m.days=[].filter.call(document.querySelectorAll('#pDays input'),function(i){return i.checked;}).map(function(i){return +i.value;}); save(); renderPlan(); }
  ['pStart','pEnd','pHalf','pPres'].forEach(function(id){$(id).addEventListener('change',readPlanner);});
  [].forEach.call(document.querySelectorAll('#pDays input'),function(i){i.addEventListener('change',readPlanner);});

  /**
   * Berechnet alle Fristen einer IPA nach den Regeln ihres Berufs (RULES). Ohne Rollenfilter, reine Funktion ohne Seiteneffekte; genutzt von Terminliste, Banner und Übersicht anderer IPAs.
   * @param {Object} m Metadaten einer IPA
   * @returns {Object} {st,en,pr,d2,d5,d7,vf,p1,p2,abr,rows,R} oder {err,msg}
   */
  function computePlan(m){
    var st=parse(m.start), en=parse(m.end), pr=parse(m.pres);
    if(!st||!en) return {err:'leer',msg:'Trage den ersten und den letzten IPA-Tag ein, dann erscheinen hier die Termine.'};
    if(en<st) return {err:'fehler',msg:'Der letzte IPA-Tag liegt vor dem ersten. Bitte die Daten prüfen.'};
    if(!m.days||!m.days.length) return {err:'fehler',msg:'Wähle mindestens einen Wochentag, an dem an der IPA gearbeitet wird.'};
    var Rb=rulesFor(normBeruf(m.beruf));
    var d2=nthIpaDay(st,m.days,Rb.erst), d5=Rb.z1?nthIpaDay(st,m.days,Rb.z1):null, d7=Rb.z2?nthIpaDay(st,m.days,Rb.z2):null;
    var vf=Rb.vfCal?addDays(en,Rb.vf):addWorkdays(en,Rb.vf), p1=Rb.presWork?addWorkdays(en,Rb.p1):addDays(en,Rb.p1), p2=Rb.presWork?addWorkdays(en,Rb.p2):addDays(en,Rb.p2);
    var june10=Rb.lastJune10?new Date(en.getFullYear(),5,10):null, lateNote=null;
    if(june10&&p2>june10){ p2=june10<p1?p1:june10; lateNote='Präsentation und Fachgespräch müssen spätestens am 10. Juni stattfinden.'; }
    var pDone=pr||p2, abr=new Date(pDone.getFullYear(),2,31);
    if(pDone>abr) abr=new Date(pDone.getFullYear(),6,15);
    if(pDone>abr) abr=new Date(pDone.getFullYear()+1,2,31);
    if(Rb.abrMonthly) abr=new Date(pDone.getFullYear(),pDone.getMonth()+1,0);
    var notes=[]; if(lateNote) notes.push(lateNote);
    if(d7&&d7>en) notes.push('Achtung: Der '+Rb.z2+'. IPA-Tag liegt nach der Abgabe. Den Zweitbesuch rechtzeitig vor der Abgabe ansetzen.');
    if(pr&&(pr<p1||pr>p2)) notes.push('Achtung: Der Präsentationstermin liegt ausserhalb des Fensters ('+Rb.presRule+').');
    var rows=[
      {k:'start',s:2,w:'Kontakt mit dem Betrieb',d:'vor '+f(st),a:addDays(st,-1)},
      {k:'erst',s:3,w:'Erstbesuch',d:'spätestens '+f(d2)+' ('+Rb.erst+'. IPA-Tag)',a:d2},
      {k:'zweit',s:4,w:Rb.zLabel,d:d5?(f(d5)+(d7?' bis '+f(d7):'')+' ('+Rb.zWin+')'):'–',a:d7||d5||en},
      {k:'abgabe',s:4,w:'Abgabe',d:f(en)+', bis '+(m.half==='half'?'13:00':'18:00')+' Uhr, ohne Toleranz',a:en,key:true},
      {k:'vf',s:5,w:'Bewertung der vF',d:'bis '+f(vf)+' ('+Rb.vf+(Rb.vfCal?' Tage':' Arbeitstage')+')',a:vf},
      {k:'pres',s:6,w:'Präsentation',d:pr?f(pr):('zwischen '+f(p1)+' und '+f(p2)),a:pr||p2},
      {k:'abr',s:7,w:'Abrechnung einreichen',d:Rb.abrMonthly?('bis '+f(abr)+', Auszahlung am 25. des Folgemonats'):'spätestens '+f(abr),a:abr}
    ];
    if(!d5) rows=rows.filter(function(r){ return r.k!=='zweit'; });   // Mediamatik: kein fester Zweitbesuch
    return {st:st,en:en,pr:pr,d2:d2,d5:d5,d7:d7,vf:vf,p1:p1,p2:p2,abr:abr,notes:notes,rows:rows,R:Rb};
  }
  /** Banner für abgeschlossene IPAs anstelle der Fristen. */
  function showClosedBanner(){
    $('todayKicker').textContent='Heute, '+f(today0()); $('todayMain').textContent='Diese IPA ist abgeschlossen';
    $('todaySub').textContent='Abgeschlossen am '+f(parse(meta().closed))+'. Lösche die lokalen Daten, sobald du sie nicht mehr brauchst.';
    $('todayLink').href='#schritt-7-abrechnung-und-abschluss'; $('todayLink').textContent='Zum Abschluss'; $('today').classList.add('show');
  }
  /**
   * Zentrale Anzeige der Termine: Terminliste, Banner «Heute dran», Kalenderdaten, Zeitfenster, Übersicht und Textvorlagen. Wird nach jeder Änderung an Daten, Rolle oder Beruf aufgerufen.
   */
  function renderPlan(){
    cockpitState();
    if(typeof renderTemplates==='function'&&TPLS) renderTemplates();
    renderOverview();
    renderWindows();
    renderClose();
    renderRetention();
    var m=meta(), msg=$('planMsg'), list=$('dates'), banner=$('today');
    msg.classList.remove('err'); list.hidden=true; $('termine').classList.remove('has-dates'); list.innerHTML=''; banner.classList.remove('show');
    $('icsBtn').hidden=true; $('icsHelp').hidden=true;
    var P=computePlan(m);
    if(P.err){ msg.hidden=false; msg.classList.toggle('err',P.err!=='leer'); msg.textContent=P.msg; if(isClosed(state.active)) showClosedBanner(); return; }
    msg.hidden=true;
    var st=P.st,en=P.en,pr=P.pr,d2=P.d2,d5=P.d5,d7=P.d7,vf=P.vf,p1=P.p1,p2=P.p2,abr=P.abr,notes=P.notes,rows=P.rows;
    rows=rows.filter(relRow);
    var t=today0(), next=null;
    rows.forEach(function(r){ if(!next && t<=r.a) next=r; });
    rows.forEach(function(r){
      var li=document.createElement('li'); if(r.a<t) li.className='past'; if(r===next) li.className='next';
      li.innerHTML='<span class="d-what"><a href="#'+S[r.s]+'">'+r.w+'</a></span><span class="'+(r.key?'d-key':'')+'">'+r.d+'</span>';
      list.appendChild(li);
    });
    notes.forEach(function(n){ var li=document.createElement('li'); li.innerHTML='<span class="d-what" style="color:#A3261B">Hinweis</span><span>'+n+'</span>'; list.appendChild(li); });
    list.hidden=false; $('termine').classList.add('has-dates'); $('icsBtn').hidden=false; $('icsHelp').hidden=false; window.__planRows=rows;
    window.__planEvents=[
      {k:'erst',title:'Erstbesuch (letzter möglicher Tag)',from:d2,desc:'Erstbesuch spätestens am '+P.R.erst+'. IPA-Tag',calc:true},
      d5?{k:'zweit',title:P.R.zLabel,from:d5,to:d7||d5,desc:P.R.zLabel+': '+P.R.zRule,calc:true}:null,
      {k:'abgabe',title:'Abgabe bis '+(m.half==='half'?'13:00':'18:00')+' Uhr',from:en,desc:'Abgabe ohne Toleranz; massgebend ist der Zeitpunkt des Signierens',alarm:1},
      {k:'vf',title:'Bewertung der vF fällig',from:vf,desc:'Die vF bewertet innert '+P.R.vf+(P.R.vfCal?' Tagen':' Arbeitstagen')+' nach der Abgabe',calc:true},
      pr?{k:'pres',title:'Präsentation',from:pr,desc:P.R.presDesc}:{k:'pres',title:'Präsentationsfenster',from:p1,to:p2,desc:'Präsentation '+P.R.presRule,calc:true},
      {k:'abr',title:'Abrechnung einreichen',from:abr,desc:'Letzte Frist für die Abrechnung in PkOrg',alarm:7}
    ].filter(Boolean).filter(relRow);
    if(isClosed(state.active)){ showClosedBanner(); return; }
    // Heute dran
    var step, main, sub;
    if(t<st){ step=[0,1,2].filter(function(n){return openCount(S[n])>0;})[0]; if(step===undefined) step=2; main='Vor dem Start: Schritt '+step; sub='Die IPA beginnt am '+f(st)+'.'; }
    else if(t<=d2){ step=3; main='Schritt 3: Erstbesuch'; sub='Spätestens am '+f(d2)+'.'; }
    else if(t<=en){ step=4; main=(!d5||t<d5)?'Durchführung läuft':'Schritt 4: Zweitbesuch'; sub=(d5&&t<d5)?('Nächster Termin: Zweitbesuch ab '+f(d5)+'. Abgabe am '+f(en)+'.'):('Abgabe am '+f(en)+', bis '+(m.half==='half'?'13:00':'18:00')+' Uhr.'); }
    else if(!pr||t<pr){ step=5; main='Schritt 5: Dokumentation lesen und vorbereiten'; sub=pr?('Präsentation am '+f(pr)+'. vF bewertet bis '+f(vf)+'.'):('Präsentation zwischen '+f(p1)+' und '+f(p2)+'.'); }
    else if(t<=abr){ step=(+t===+pr)?6:7; main=(+t===+pr)?'Heute: Präsentation':'Schritt 7: Abrechnung und Abschluss'; sub='Abrechnung spätestens '+f(abr)+' einreichen.'; }
    else { step=7; main='Abrechnungsfrist vorbei'; sub='Die Abrechnungsfrist ('+f(abr)+') ist vorbei.'; }
    var oc=openCount(S[step]), tot=relCount(S[step]);
    $('todayKicker').textContent='Heute, '+f(t);
    $('todayMain').textContent=main;
    if(!tot){
      // Dieser Schritt betrifft die gewählte Rolle nicht: auf den nächsten eigenen Termin verweisen
      $('todaySub').textContent='Als '+rolesText()+' hast du in diesem Schritt keine Aufgaben.'+(next?(' Nächster Termin für dich: '+next.w+', '+next.d+'.'):'');
      $('todayLink').href='#termine'; $('todayLink').textContent='Zu den Terminen';
    } else {
      $('todaySub').textContent=sub+(oc?(' Offen in Schritt '+step+': '+oc+(oc===1?' Punkt.':' Punkte.')):(' Schritt '+step+' ist abgehakt.'));
      $('todayLink').href='#'+S[step]; $('todayLink').textContent='Zu Schritt '+step;
    }
    banner.classList.add('show');
  }

  // ---------- Dateien speichern ----------
  // Als gehostete Seite (claude.ai-Artifact) dürfen Seiten nicht selbst herunterladen; dort speichert die Plattform
  // über claude.use('downloads'). Als lokale Datei bleibt es beim normalen Download-Link.
  var DL=null;
  try{ if(window.claude&&typeof window.claude.use==='function') window.claude.use('downloads').then(function(d){ DL=d; },function(){}); }catch(e){}
  /**
   * Bietet eine erzeugte Datei zum Speichern an: im Artifact über die Plattform, sonst als Download-Link.
   * @param {string} name Dateiname mit Endung
   * @param {string} data Inhalt
   * @param {string} type MIME-Typ
   * @returns {Promise<boolean>} true, wenn gespeichert oder angeboten; false bei Ablehnung oder Fehler
   */
  function saveFile(name,data,type){
    if(DL) return DL.save({filename:name,data:new Blob([data],{type:type})}).then(function(){ return true; },function(){ return false; });
    var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([data],{type:type})); a.download=name;
    document.body.appendChild(a); a.click(); setTimeout(function(){URL.revokeObjectURL(a.href); a.remove();},500);
    return Promise.resolve(true);
  }

  /**
   * Prüft fremde Daten (Sicherung oder Abgleich) und übernimmt nur gültige Werte.
   * Schutz vor beschädigten oder manipulierten Dateien.
   * @param {Object} s Zustand mit profiles, checks, meta, time
   * @returns {{profiles:Array, checks:Object, meta:Object, time:Object}}
   */
  function cleanState(s){
    var mig={}; Object.keys(s.checks).forEach(function(pid){ var c=s.checks[pid]||{}, n={}; Object.keys(c).forEach(function(k){ n[MIGRATE[k]||k]=!!c[k]; }); mig[pid]=n; });
    // Termine nur übernehmen, wenn sie gültig sind (Schutz vor beschädigten oder manipulierten Dateien)
    var D=/^\d{4}-\d{2}-\d{2}$/, meta={};
    Object.keys(s.meta||{}).forEach(function(pid){ var m=s.meta[pid]||{};
      meta[pid]={start:D.test(m.start)?m.start:'',end:D.test(m.end)?m.end:'',pres:D.test(m.pres)?m.pres:'',
        half:m.half==='half'?'half':'full',
        days:Array.isArray(m.days)?m.days.map(Number).filter(function(d){return d>=1&&d<=5;}):[1,2,3,4,5],
        roles:Array.isArray(m.roles)?m.roles.filter(function(x){return ['HEX','NEX'].indexOf(x)>-1;}):[]};
      if(D.test(m.closed)) meta[pid].closed=m.closed;
      meta[pid].beruf=m.beruf?normBeruf(m.beruf):'';
      if(typeof m.color==='number'&&m.color>=0&&m.color<8) meta[pid].color=m.color; });
    // Zeiten nur mit gültigen Werten übernehmen
    var TK=['val','erst','zweit','lesen','pres'], tm2={};
    Object.keys(s.time||{}).forEach(function(pid){ if(!Array.isArray(s.time[pid])) return;
      tm2[pid]=s.time[pid].filter(function(e){ return e&&TK.indexOf(e.task)>-1&&D.test(e.date); }).slice(0,500).map(function(e,i){
        return {id:/^[\w-]{1,40}$/.test(e.id)?e.id:'t'+i+'-'+Date.now().toString(36),date:e.date,task:e.task,min:Math.min(1440,Math.max(0,Math.round(+e.min||0))),
          note:String(e.note||'').slice(0,120),travel:(e.travel==='oev'||e.travel==='km')?e.travel:'',chf:Math.min(1000,Math.max(0,+e.chf||0)),km:Math.min(2000,Math.max(0,+e.km||0))}; }); });
    return {profiles:s.profiles.map(function(p){return {id:String(p.id).slice(0,40),name:String(p.name).slice(0,40)};}),checks:mig,meta:meta,time:tm2};
  }

  // ---------- Sicherung ----------
  $('exportBtn').addEventListener('click',function(){
    state.lastBackup=new Date().toISOString(); state.changes=0; state.firstChange=null; try{localStorage.setItem(KEY,JSON.stringify(state));}catch(e){} renderBackup();
    var data=JSON.stringify({app:'ipa-leitfaden',version:1,leitfaden:'{{VERSION}}',saved:state.lastBackup,state:state},null,2);
    var d=new Date(), p2=function(n){return String(n).padStart(2,'0');};
    saveFile('ipa-leitfaden-sicherung-'+d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())+'_'+p2(d.getHours())+'-'+p2(d.getMinutes())+'.json',data,'application/json')
      .then(function(ok){ showImport(ok?'Sicherung gespeichert.':'Sicherung nicht gespeichert.',!ok); });
  });
  $('importBtn').addEventListener('click',function(){ $('importFile').value=''; $('importFile').click(); });
  $('importFile').addEventListener('change',function(e){
    var file=e.target.files[0]; if(!file) return;
    var r=new FileReader();
    r.onload=function(){
      try{
        var j=JSON.parse(r.result), s=j&&j.state;
        if(!j||j.app!=='ipa-leitfaden'||!s||!Array.isArray(s.profiles)||!s.profiles.length||typeof s.checks!=='object') throw new Error();
        if(!confirm('Sicherung vom '+(j.saved?new Date(j.saved).toLocaleDateString('de-CH')+', '+new Date(j.saved).toLocaleTimeString('de-CH',{hour:'2-digit',minute:'2-digit'})+' Uhr':'unbekannt')+' laden? Die aktuellen Häkchen und Termine werden ersetzt.')) return;
        var c=cleanState(s);
        state={profiles:c.profiles,active:String(s.active),checks:c.checks,meta:c.meta,time:c.time,pu:state.pu,gone:state.gone,lastBackup:j.saved||null,changes:0};
        if(!state.profiles.some(function(p){return p.id===state.active;})) state.active=state.profiles[0].id;
        save(); renderProfiles(); applyChecks(); loadPlanner(); showImport('Sicherung geladen.',false);
      }catch(err){ showImport('Diese Datei ist keine gültige Sicherung des Leitfadens.',true); }
    };
    r.readAsText(file);
  });
  /**
   * Zeigt eine Meldung zum Laden einer Sicherung (verschwindet nach 6 Sekunden).
   * @param {string} t Text
   * @param {boolean} [err] als Fehler darstellen
   */
  function showImport(t,err){ var m=$('importMsg'); m.textContent=t; m.classList.toggle('err',!!err); setTimeout(function(){ if(m.textContent===t) m.textContent=''; },6000); }

  // ---------- Abgleich zwischen Geräten über GitHub ----------
  // Optional: Die Daten liegen zusätzlich als JSON-Datei in einem privaten Repo (Standard tline09/ipa-leitfaden-daten).
  // Zugriff mit einem persönlichen Schlüssel (fine-grained token, nur dieses Repo, Contents: Read and write).
  // Der Schlüssel bleibt in diesem Browser und kommt nie in eine Sicherung. Ohne Schlüssel sendet die Seite nichts.
  // Zusammenführen pro IPA: Jede IPA trägt die Zeit ihrer letzten Änderung (state.pu); die neuere gewinnt.
  // Gelöschte IPAs merken sich die Löschzeit (state.gone), damit sie nicht zurückkommen.
  var GHKEY='ipa-leitfaden-gh', GH_REPO='tline09/ipa-leitfaden-daten', GH_FILE='ipa-leitfaden.json';
  var gh=null; try{ gh=JSON.parse(localStorage.getItem(GHKEY)||'null'); }catch(e){}
  if(gh&&!(gh.repo&&gh.token&&gh.file)) gh=null;
  var ghState='', ghText='', ghT=null, ghBusy=false, ghAgain=false, ghDays=null, ghBase=null;
  /**
   * Fasst alles, was zu einer IPA gehört, als Text zusammen (zum Erkennen von Änderungen).
   * @param {Object} st Zustand
   * @param {string} pid IPA-Kennung
   * @returns {string}
   */
  function ipaSlice(st,pid){
    var p=(st.profiles||[]).filter(function(x){ return x.id===pid; })[0];
    return JSON.stringify([p&&p.name,(st.checks||{})[pid]||{},(st.meta||{})[pid]||null,(st.time||{})[pid]||null]);
  }
  /**
   * Hat eine IPA schon Inhalte (Häkchen, Daten, Zeiten)? Für den ersten Abgleich ohne Zeitstempel.
   * @param {string} pid IPA-Kennung
   * @returns {boolean}
   */
  function ipaHasContent(pid){
    var c=state.checks[pid]||{}, m=(state.meta||{})[pid]||{}, t=(state.time||{})[pid]||[];
    return Object.keys(c).some(function(k){ return c[k]; })||!!m.start||!!m.beruf||t.length>0;
  }
  /**
   * Merkt sich den Stand jeder IPA als Ausgangspunkt für das Erkennen von Änderungen.
   */
  function ghResetBase(){ ghBase={}; state.profiles.forEach(function(p){ ghBase[p.id]=ipaSlice(state,p.id); }); }
  state.pu=state.pu||{}; state.gone=state.gone||{};
  state.profiles.forEach(function(p){ if(state.pu[p.id]==null) state.pu[p.id]=ipaHasContent(p.id)?1:0; });
  ghResetBase();
  /**
   * Setzt bei geänderten IPAs die Änderungszeit und merkt sich gelöschte IPAs. Wird bei jedem Speichern aufgerufen.
   */
  function markChanged(){
    if(!ghBase) return;
    var now=Date.now(), seen={}; state.pu=state.pu||{}; state.gone=state.gone||{};
    state.profiles.forEach(function(p){ seen[p.id]=1; var sl=ipaSlice(state,p.id); if(ghBase[p.id]!==sl){ state.pu[p.id]=now; ghBase[p.id]=sl; } });
    Object.keys(ghBase).forEach(function(id){ if(!seen[id]){ state.gone[id]=now; delete ghBase[id]; delete state.pu[id]; } });
  }
  /**
   * Führt den eigenen Stand mit dem Stand aus dem Repo zusammen: pro IPA gewinnt die neuere Änderung.
   * @param {Object} rem geprüfter Stand aus dem Repo (profiles, checks, meta, time, pu, gone)
   * @returns {Object} zusammengeführter Stand
   */
  function ghMerge(rem){
    var gone={}, ids=[], out={profiles:[],checks:{},meta:{},time:{},pu:{},gone:gone};
    [state.gone||{},rem.gone||{}].forEach(function(g){ Object.keys(g).forEach(function(id){ var v=+g[id]||0; if(v>(gone[id]||0)) gone[id]=v; }); });
    state.profiles.forEach(function(p){ ids.push(p.id); });
    rem.profiles.forEach(function(p){ if(ids.indexOf(p.id)<0) ids.push(p.id); });
    ids.forEach(function(id){
      var lp=state.profiles.filter(function(p){ return p.id===id; })[0], rp=rem.profiles.filter(function(p){ return p.id===id; })[0];
      var lu=+(state.pu||{})[id]||0, ru=+(rem.pu||{})[id]||0, useR=!!rp&&(!lp||ru>=lu), t=Math.max(lp?lu:0,rp?ru:0);
      if(gone[id]&&gone[id]>=t) return;
      var src=useR?rem:state, p=useR?rp:lp;
      out.profiles.push({id:id,name:p.name}); out.checks[id]=(src.checks||{})[id]||{};
      if(src.meta&&src.meta[id]) out.meta[id]=src.meta[id];
      if(src.time&&src.time[id]) out.time[id]=src.time[id];
      out.pu[id]=useR?ru:lu;
    });
    return out;
  }
  /**
   * Baut den Inhalt der Datei im Repo in fester Reihenfolge (damit gleiche Stände gleichen Text ergeben).
   * @param {Object} x Stand mit profiles, checks, meta, time, pu, gone
   * @returns {string}
   */
  function ghPayload(x){
    var o={profiles:x.profiles.map(function(p){ return {id:p.id,name:p.name}; }),checks:{},meta:{},time:{},pu:{},gone:x.gone||{}};
    x.profiles.forEach(function(p){ o.checks[p.id]=(x.checks||{})[p.id]||{}; if(x.meta&&x.meta[p.id]) o.meta[p.id]=x.meta[p.id]; if(x.time&&x.time[p.id]) o.time[p.id]=x.time[p.id]; o.pu[p.id]=+(x.pu||{})[p.id]||0; });
    return JSON.stringify({app:'ipa-leitfaden',version:1,state:o});
  }
  /**
   * Kodiert Text (UTF-8) als Base64 für die GitHub-Schnittstelle.
   * @param {string} t Text
   * @returns {string}
   */
  function b64e(t){ var b=new TextEncoder().encode(t), s=''; for(var i=0;i<b.length;i+=8192) s+=String.fromCharCode.apply(null,b.subarray(i,i+8192)); return btoa(s); }
  /**
   * Dekodiert Base64 von GitHub zu Text (UTF-8).
   * @param {string} t Base64
   * @returns {string}
   */
  function b64d(t){ return new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g,'')),function(c){ return c.charCodeAt(0); })); }
  /**
   * Anfrage an die GitHub-Schnittstelle für das verbundene Repo.
   * @param {string} method GET oder PUT
   * @param {Object} [body] Inhalt (wird als JSON gesendet)
   * @param {string} [path] Pfad im Repo; Standard: die Datendatei
   * @returns {Promise<Response>}
   */
  function ghReq(method,body,path){
    return fetch('https://api.github.com/repos/'+gh.repo+(path==null?'/contents/'+encodeURIComponent(gh.file):path),
      {method:method,cache:'no-store',body:body?JSON.stringify(body):undefined,headers:{Authorization:'Bearer '+gh.token,Accept:'application/vnd.github+json'}});
  }
  /**
   * Übersetzt eine Fehlerantwort von GitHub in einen verständlichen Satz.
   * @param {number} st HTTP-Status
   * @returns {Promise<string>}
   */
  function ghWhy(st){
    if(st===401) return Promise.resolve('Der Schlüssel ist ungültig oder abgelaufen. Erstelle auf GitHub einen neuen.');
    if(st===403||st===404) return ghReq('GET',null,'').then(function(r){
      if(r.status===404) return 'Der Schlüssel sieht das Repo nicht. Auf GitHub beim Schlüssel unter «Repository access» das Repo '+gh.repo+' auswählen.';
      if(r.ok) return 'Der Schlüssel darf nicht schreiben. Auf GitHub beim Schlüssel «Contents» auf «Read and write» stellen.';
      return 'GitHub meldet Fehler '+st+'. Bitte später nochmals versuchen.';
    },function(){ return 'GitHub meldet Fehler '+st+'. Bitte später nochmals versuchen.'; });
    return Promise.resolve('GitHub meldet Fehler '+st+'. Bitte später nochmals versuchen.');
  }
  /**
   * Plant einen Abgleich ein paar Sekunden nach der letzten Änderung (mehrere Änderungen = ein Abgleich).
   */
  function ghSoon(){ if(!gh) return; clearTimeout(ghT); ghT=setTimeout(ghSync,4000); }
  /**
   * Holt den Stand aus dem Repo, führt ihn mit dem eigenen zusammen und schreibt das Ergebnis zurück, wenn nötig.
   * @returns {Promise<void>}
   */
  function ghSync(){
    if(!gh) return Promise.resolve(); clearTimeout(ghT);
    if(ghBusy){ ghAgain=true; return Promise.resolve(); }
    ghBusy=true; ghShow('busy','Gleicht ab …');
    var tries=0;
    /**
     * Ein Durchgang: lesen, zusammenführen, schreiben. Bei gleichzeitigem Schreiben von einem anderen Gerät nochmals.
     * @returns {Promise<boolean>} true, wenn abgeglichen
     */
    function round(){
      tries++;
      return ghReq('GET').then(function(r){
        var exp=r.headers.get('github-authentication-token-expiration');
        if(exp){ var n=Math.ceil((Date.parse(exp.replace(' UTC','Z').replace(' ','T'))-Date.now())/864e5); ghDays=isNaN(n)?null:n; }
        if(r.status===404) return {sha:null,rem:null};
        if(!r.ok) return ghWhy(r.status).then(function(t){ throw new Error(t); });
        return r.json().then(function(j){
          if(j.content||!j.size) return {sha:j.sha,raw:j.content||''};
          return ghReq('GET',null,'/git/blobs/'+j.sha).then(function(b){ return b.json(); }).then(function(b){ return {sha:j.sha,raw:b.content}; });
        }).then(function(x){
          if(!x.raw) return {sha:x.sha,rem:null};
          var f=JSON.parse(b64d(x.raw)), s=f&&f.state;
          if(!f||f.app!=='ipa-leitfaden'||!s||!Array.isArray(s.profiles)||typeof s.checks!=='object') throw new Error('Die Datei im Repo gehört nicht zum IPA-Leitfaden. Ich überschreibe sie nicht.');
          var c=cleanState(s), num=function(o){ var n={}; Object.keys(o||{}).forEach(function(k){ var v=+o[k]; if(isFinite(v)&&v>=0) n[String(k).slice(0,40)]=v; }); return n; };
          c.pu=num(s.pu); c.gone=num(s.gone); return {sha:x.sha,rem:c};
        });
      }).then(function(x){
        if(!gh) return true;
        var before=JSON.stringify([state.profiles,state.checks,state.meta,state.time]);
        if(x.rem){
          var m=ghMerge(x.rem);
          if(m.profiles.length){
            state.profiles=m.profiles; state.checks=m.checks; state.meta=m.meta; state.time=m.time; state.pu=m.pu; state.gone=m.gone;
            if(!state.profiles.some(function(p){ return p.id===state.active; })) state.active=state.profiles[0].id;
            ghResetBase(); try{ localStorage.setItem(KEY,JSON.stringify(state)); }catch(e){}
            if(JSON.stringify([state.profiles,state.checks,state.meta,state.time])!==before){ renderProfiles(); applyChecks(); loadPlanner(); }
          }
          if(ghPayload(state)===ghPayload(x.rem)) return true;
        }
        return ghReq('PUT',{message:'IPA-Leitfaden: Abgleich',content:b64e(ghPayload(state)),sha:x.sha||undefined}).then(function(p){
          if(p.ok) return true;
          if((p.status===409||p.status===422)&&tries<4) return new Promise(function(z){ setTimeout(z,400*tries); }).then(round);
          return ghWhy(p.status).then(function(t){ throw new Error(t); });
        });
      });
    }
    return round().then(function(){
      var t='Zuletzt abgeglichen um '+new Date().toLocaleTimeString('de-CH',{hour:'2-digit',minute:'2-digit'})+' Uhr.';
      if(ghDays!=null&&ghDays<21) t+=' Dein Schlüssel läuft in '+ghDays+(ghDays===1?' Tag':' Tagen')+' ab. Erneuere ihn auf GitHub.';
      ghShow('ok',t);
    },function(e){
      ghShow('err', e instanceof TypeError?'Keine Verbindung. Deine Daten sind auf diesem Gerät gespeichert und werden später abgeglichen.'
        : e instanceof SyntaxError?'Die Datei im Repo ist beschädigt. Ich überschreibe sie nicht.' : (e&&e.message)||'Abgleich fehlgeschlagen.');
    }).then(function(){ ghBusy=false; if(ghAgain){ ghAgain=false; ghSoon(); } });
  }
  /**
   * Zeigt den Zustand des Abgleichs (Punkt in der IPA-Leiste und Text in «Sicherung und Druck»).
   * @param {string} st '' (nicht verbunden), busy, ok oder err
   * @param {string} [t] Text
   */
  function ghShow(st,t){
    ghState=gh?st:''; if(t!==undefined) ghText=t;
    var d=$('syncDot'), m=$('ghMsg');
    if(d){ d.hidden=!gh; d.className='sync-dot '+ghState; var lab={busy:'Gleicht ab',ok:'Abgeglichen',err:'Abgleich prüfen'}[ghState]||'';
      d.title=lab+(ghText?': '+ghText:''); d.setAttribute('aria-label','Abgleich: '+lab); }
    if(m) m.textContent=gh?ghText:'';
  }
  /**
   * Baut den Bereich «Abgleich zwischen Geräten»: Anleitung und Formular oder Verbindungsstand.
   */
  function renderGh(){
    var box=$('ghBox'); if(!box) return; box.textContent='';
    /**
     * Erzeugt ein Element mit Klasse und Text.
     * @param {string} tag Elementname
     * @param {string} [cls] Klasse
     * @param {string} [txt] Text
     * @returns {HTMLElement}
     */
    function el(tag,cls,txt){ var e=document.createElement(tag); if(cls) e.className=cls; if(txt) e.textContent=txt; box.appendChild(e); return e; }
    if(gh){
      var p=el('p','gh-on'); p.appendChild(document.createTextNode('Verbunden mit ')); var b=document.createElement('strong'); b.textContent=gh.repo; p.appendChild(b); p.appendChild(document.createTextNode('.'));
      var msg=el('p','gh-msg'); msg.id='ghMsg'; msg.setAttribute('role','status');
      var row=el('div','data-btns');
      var s=document.createElement('button'); s.type='button'; s.className='link-btn'; s.textContent='Jetzt abgleichen'; s.addEventListener('click',ghSync); row.appendChild(s);
      var x=document.createElement('button'); x.type='button'; x.className='link-btn'; x.textContent='Trennen'; row.appendChild(x);
      x.addEventListener('click',function(){ if(!confirm('Abgleich auf diesem Gerät trennen? Deine Daten bleiben hier und im Repo.')) return; gh=null; try{ localStorage.removeItem(GHKEY); }catch(e){} renderGh(); ghShow(''); renderBackup(); });
      ghShow(ghState,ghText);
      return;
    }
    el('p','hint','Mit einem eigenen Schlüssel siehst du deine IPAs auf Handy und Computer. Die Daten liegen in deinem privaten Repo.');
    var ol=el('ol','gh-steps');
    [['Schlüssel auf GitHub erstellen','https://github.com/settings/personal-access-tokens/new?name=ipa-leitfaden&description=Abgleich+IPA-Leitfaden&contents=write'],
     ['Bei «Repository access»: «Only select repositories», dann ipa-leitfaden-daten'],['Bei «Permissions»: «Contents» auf «Read and write»'],['«Generate token», Schlüssel kopieren und hier einfügen']].forEach(function(x){
      var li=document.createElement('li');
      if(x[1]){ var a=document.createElement('a'); a.href=x[1]; a.target='_blank'; a.rel='noopener'; a.textContent=x[0]; li.appendChild(a); } else li.textContent=x[0];
      ol.appendChild(li); });
    var f=el('form','gh-form'); f.setAttribute('autocomplete','off');
    var l1=document.createElement('label'); l1.textContent='Schlüssel'; var tk=document.createElement('input'); tk.type='password'; tk.id='ghToken'; tk.placeholder='github_pat_…'; tk.setAttribute('autocomplete','off'); l1.appendChild(tk); f.appendChild(l1);
    var l2=document.createElement('label'); l2.textContent='Repo'; var rp=document.createElement('input'); rp.type='text'; rp.id='ghRepo'; rp.value=GH_REPO; rp.setAttribute('autocapitalize','off'); l2.appendChild(rp); f.appendChild(l2);
    var go=document.createElement('button'); go.type='submit'; go.className='save-btn'; go.textContent='Verbinden'; f.appendChild(go);
    var fm=document.createElement('p'); fm.className='gh-msg'; fm.setAttribute('role','status'); f.appendChild(fm);
    f.addEventListener('submit',function(e){ e.preventDefault();
      var r=rp.value.trim(), k=tk.value.trim();
      if(!/^[\w.-]+\/[\w.-]+$/.test(r)||k.length<20){ fm.textContent='Bitte Schlüssel und Repo (name/repo) prüfen.'; return; }
      gh={repo:r,token:k,file:GH_FILE}; try{ localStorage.setItem(GHKEY,JSON.stringify(gh)); }catch(err){}
      renderGh(); renderBackup(); ghSync(); });
  }
  renderGh(); ghShow(''); renderBackup();
  if(gh) setTimeout(ghSync,300);
  document.addEventListener('visibilitychange',function(){ if(document.visibilityState==='visible'&&gh) ghSync(); });
  window.addEventListener('online',function(){ if(gh) ghSync(); });

  // ---------- Sicherungs-Erinnerung ----------
  /**
   * Zeigt Stand der letzten Sicherung und den Hinweis «Sicherung fällig» (25 Änderungen bzw. 7/14 Tage).
   */
  function renderBackup(){
    var el=$('backupState'); if(!el) return;
    // Mit Abgleich über GitHub ist das Repo die Sicherung (jeder Abgleich ist eine Version): keine Erinnerung
    if(typeof gh!=='undefined'&&gh){ el.textContent='Gesichert über den Abgleich im Repo. Ältere Stände findest du dort im Verlauf.'; el.classList.remove('due'); var b0=$('backupBadge'); if(b0){ b0.hidden=canStore; b0.textContent='Speichern nicht möglich'; } return; }
    var last=state.lastBackup?new Date(state.lastBackup):null, ch=state.changes||0;
    var days=last?Math.floor((Date.now()-last.getTime())/864e5):null;
    var hm2=last?last.toLocaleTimeString('de-CH',{hour:'2-digit',minute:'2-digit'}):'';
    var txt=last?('Letzte Sicherung: '+(days===0?'heute um '+hm2+' Uhr':days===1?'gestern um '+hm2+' Uhr':'vor '+days+' Tagen')+(ch>0?' · seither '+ch+(ch===1?' Änderung':' Änderungen'):'')):'Noch keine Sicherung gespeichert';
    var first=state.firstChange?new Date(state.firstChange):null;
    var since=first?Math.floor((Date.now()-first.getTime())/864e5):0;
    // Erst warnen, wenn es einen echten Anlass gibt: viele Änderungen oder ungesicherte Änderungen seit Tagen
    var due=ch>0&&(ch>=25||(last?days>=14:since>=7));
    if(due&&!last) txt+=' · bitte jetzt sichern';
    el.textContent=txt; el.classList.toggle('due',due);
    var bd=$('backupBadge');
    if(bd){ bd.hidden=!(due||!canStore); bd.textContent=!canStore?'Speichern nicht möglich':'Sicherung fällig'; }
  }
  window.renderBackup=renderBackup;

  // ---------- Abschnitt drucken ----------
  var PRINT_KEYS={'schritt-0-vorbereitung':['start'],'schritt-1-validierung':['start'],'schritt-2-kontakt-und-termine':['erst','zweit','pres'],'schritt-3-erstbesuch':['erst','zweit','abgabe'],'schritt-4-zweitbesuch':['zweit','abgabe','vf'],'schritt-5-dokumentation-lesen-und-vorbereiten':['vf','pres'],'schritt-6-praesentation-bewertung-feedback':['pres','abr'],'schritt-7-abrechnung-und-abschluss':['abr']};
  /**
   * Maskiert Text für den Einsatz in HTML.
   * @param {string} s
   * @returns {string}
   */
  function esc(s){ var d=document.createElement('div'); d.textContent=s; return d.innerHTML; }
  /**
   * Bereitet den Druck eines Abschnitts vor (leer oder mit Häkchen, mit Notizlinien).
   * @param {string} sid
   * @param {"leer"|"stand"} mode
   */
  function preparePrint(sid,mode){
    var sec=document.getElementById(sid), area=$('printArea'); if(!sec) return;
    var h2=sec.querySelector('h2'), tt=h2.querySelector('.sec-title'), title=(tt?tt.textContent:h2.textContent);
    var rows=(window.__planRows||[]).filter(function(r){return (PRINT_KEYS[sid]||[]).indexOf(r.k)>-1;});
    var dates=rows.length?('<div class="pa-dates">'+rows.map(function(r){return '<p><strong>'+esc(r.w)+':</strong> '+esc(r.d)+'</p>';}).join('')+'</div>'):'';
    var clone=sec.cloneNode(true); clone.removeAttribute('id');
    var orig=sec.querySelectorAll('.checklist input'), cl=clone.querySelectorAll('.checklist input');
    [].forEach.call(cl,function(b,i){ var on=mode==='checked'&&orig[i].checked; b.checked=on; if(on) b.setAttribute('checked',''); else b.removeAttribute('checked'); b.removeAttribute('data-id'); });
    var notes='<div class="pa-notes"><p>Notizen</p>'+new Array(9).join('<div></div>')+'</div>';
    area.innerHTML='<table class="pa"><thead><tr><td><div class="pa-head"><strong>'+esc(title)+'</strong><span>IPA: '+esc(currentName())+' · '+esc(berufKurz())+(myRoles().length?' · Rolle: '+esc(rolesText()):'')+' · '+(mode==='checked'?'mit Häkchen':'leere Vorlage')+' · gedruckt am '+esc(f(today0()))+'</span></div></td></tr></thead><tbody><tr><td>'+dates+'<div class="pa-body"></div>'+notes+'</td></tr></tbody></table>';
    area.querySelector('.pa-body').appendChild(clone);
    document.body.classList.add('print-part'); document.body.classList.toggle('print-blank',mode!=='checked');
  }
  /** Räumt nach dem Drucken auf (Druckklassen und eingefügte Köpfe entfernen). */
  function cleanupPrint(){ document.body.classList.remove('print-part','print-blank'); $('printArea').innerHTML=''; }
  window.addEventListener('afterprint',cleanupPrint);
  window.__preparePrint=preparePrint;
  document.querySelectorAll('[data-print]').forEach(function(btn){
    btn.addEventListener('click',function(){ preparePrint(btn.dataset.print,btn.dataset.mode); window.print(); });
  });

  // ---------- Zuklappbare Nachschlageteile ----------
  /**
   * Klappt einen Nachschlageteil auf oder zu (hidden="until-found", damit die Browsersuche ihn findet).
   * @param {HTMLElement} sec
   * @param {boolean} open
   */
  function setOpen(sec,open){
    var btn=sec.querySelector('.sec-toggle'), body=sec.querySelector('.sec-body'); if(!btn||!body) return;
    btn.setAttribute('aria-expanded',open?'true':'false'); sec.classList.toggle('is-collapsed',!open);
    if(open) body.removeAttribute('hidden'); else body.setAttribute('hidden','until-found');
    btn.querySelector('.sec-toggle-hint').textContent=open?'zuklappen':'Zum Nachschlagen · aufklappen';
    if(typeof markScrollable==='function') setTimeout(markScrollable,0);
  }
  document.querySelectorAll('.sec-toggle').forEach(function(b){ b.addEventListener('click',function(){ var s=b.closest('section'); setOpen(s,s.classList.contains('is-collapsed')); }); });
  document.querySelectorAll('.sec-body').forEach(function(b){ b.addEventListener('beforematch',function(){ setOpen(b.closest('section'),true); }); });
  /** Öffnet den zugeklappten Abschnitt, auf den die Adresse (#…) zeigt. */
  function openFromHash(){ var id=decodeURIComponent(location.hash.slice(1)), s=id&&document.getElementById(id); if(s&&s.classList.contains('collapsible')) setOpen(s,true); }
  window.addEventListener('hashchange',openFromHash); openFromHash();

  // ---------- Handy-Menü ----------
  var side=$('side'), menuBtn=$('menuBtn'), mq=window.matchMedia('(max-width:900px)');
  /**
   * Öffnet oder schliesst das Menü auf dem Handy.
   * @param {boolean} open
   */
  function setMenu(open){ side.classList.toggle('open',open); menuBtn.setAttribute('aria-expanded',open?'true':'false'); menuBtn.textContent=open?'Schliessen':'Menü'; }
  menuBtn.addEventListener('click',function(){ setMenu(!side.classList.contains('open')); });
  document.querySelectorAll('.nav-list a').forEach(function(a){ a.addEventListener('click',function(){
    var s=document.getElementById(a.getAttribute('href').slice(1)); if(s&&s.classList.contains('collapsible')) setOpen(s,true);
    if(mq.matches) setMenu(false); }); });

  // ---------- Übersicht aller IPAs ----------
  /**
   * Wie relRow(), aber für beliebige Rollen (Übersicht anderer IPAs).
   * @param {{k:string}} r
   * @param {string[]} roles
   * @returns {boolean}
   */
  function relRowFor(r,roles){ var rr=ROW_ROLES[r.k]; return !roles.length||!rr||rr.some(function(x){return roles.indexOf(x)>-1;}); }
  var allItems=[].map.call(document.querySelectorAll('.checklist li[data-roles]'),function(li){ var s=li.closest('[data-beruf]'); return {id:li.querySelector('input').dataset.id, roles:li.dataset.roles.split(' '), beruf:s?s.getAttribute('data-beruf').split(' '):null}; });
  /**
   * Metadaten einer beliebigen IPA, ohne sie anzulegen.
   * @param {string} pid
   * @returns {Object}
   */
  function m2(pid){ return (state.meta||{})[pid]||{}; }
  /**
   * Reiter «Übersicht»: alle offenen IPAs mit Beruf, Rolle, nächstem Termin und offenen Punkten, nach Dringlichkeit sortiert. Erst ab zwei offenen IPAs sichtbar.
   */
  function renderOverview(){
    var sec=$('uebersicht'), body=$('ovBody'), navItem=document.querySelector('[data-nav="uebersicht"]');
    var openP=state.profiles.filter(function(p){return !isClosed(p.id);}), many=openP.length>1;
    $('tab-uebersicht').hidden=!many; if(!many&&curTab==='uebersicht') setTab('termine'); if(navItem) navItem.hidden=!many;
    if(!many) return;
    var t=today0(), rows=openP.map(function(p){
      var m=(state.meta||{})[p.id]||{}, roles=Array.isArray(m.roles)?m.roles:[], c=state.checks[p.id]||{};
      var pb=normBeruf(m.beruf);
      var mine=allItems.filter(function(it){ return (!roles.length||it.roles.some(function(x){return roles.indexOf(x)>-1;}))&&(!it.beruf||it.beruf.indexOf(pb)>-1); });
      var done=mine.filter(function(it){return c[it.id];}).length;
      var next=null, P=computePlan({start:m.start,end:m.end,half:m.half,pres:m.pres,days:m.days||[1,2,3,4,5]});
      if(!P.err){ P.rows.filter(function(r){return relRowFor(r,roles);}).forEach(function(r){ if(!next&&r.a>=t) next=r; }); }
      return {p:p,roles:roles,beruf:pb,done:done,total:mine.length,next:next,hasDates:!P.err};
    });
    rows.sort(function(a,b){ return (a.next?a.next.a.getTime():9e15)-(b.next?b.next.a.getTime():9e15); });
    body.innerHTML='';
    var cl=state.profiles.filter(function(p){return isClosed(p.id);}).length, oc=$('ovClosed'); if(oc){ oc.textContent=cl?cl+(cl===1?' abgeschlossene IPA':' abgeschlossene IPAs')+' in der Auswahl unter «Abgeschlossen».':''; }
    rows.forEach(function(r){
      var tr=document.createElement('tr'); if(r.p.id===state.active) tr.className='is-active';
      var td1=document.createElement('td'); var nm=document.createElement('span'); nm.className='ov-name'; var dot=document.createElement('span'); dot.className='ipa-dot'; dot.setAttribute('aria-hidden','true'); dot.style.background=colorOf(r.p.id); nm.appendChild(dot); nm.appendChild(document.createTextNode(r.p.name)); td1.appendChild(nm);
      if(r.p.id===state.active){ var tg=document.createElement('span'); tg.className='ov-tag'; tg.textContent='aktiv'; td1.appendChild(tg); }
      var tdB=document.createElement('td'); tdB.textContent=berufKurz(m2(r.p.id));
      var td2=document.createElement('td'); td2.textContent=r.roles.length?r.roles.join(' / '):'alle';
      var td3=document.createElement('td'); td3.className='ov-next';
      if(r.next){ td3.textContent=r.next.w; var sm=document.createElement('small'); sm.textContent=r.next.d; td3.appendChild(sm); }
      else td3.textContent=r.hasDates?'Keine offenen Termine':'Noch keine Daten';
      var td4=document.createElement('td'); var open=r.total-r.done;
      td4.textContent=open+' von '+r.total; var bar=document.createElement('div'); bar.className='ov-bar'; var bi=document.createElement('i'); bi.style.width=(r.total?Math.round(r.done/r.total*100):0)+'%'; bar.appendChild(bi); td4.appendChild(bar);
      var td5=document.createElement('td');
      if(r.p.id!==state.active){ var b=document.createElement('button'); b.type='button'; b.className='ov-open'; b.textContent='Öffnen'; b.setAttribute('aria-label',r.p.name+' öffnen');
        b.addEventListener('click',function(){ state.active=r.p.id; save(); renderProfiles(); applyChecks(); loadPlanner(); window.scrollTo(0,0); }); td5.appendChild(b); }
      [td1,tdB,td2,td3,td4,td5].forEach(function(td){tr.appendChild(td);}); body.appendChild(tr);
    });
  }

  // ---------- Rückmeldung zur Validierung ----------
  // Ein- und ausschaltbare Zusatzfunktionen (Kurzfassung: aus; Code bleibt für später)
  var FEATURES={rueckmeldung:false,vorlagen:false};
  var fbExcluded={}, fbDirty=false;
  (function(){
    var sec=document.getElementById('schritt-1-validierung'); if(!sec||!FEATURES.rueckmeldung) return;
    var box=document.createElement('div'); box.className='fb-box screen-only'; box.id='fbBox';
    box.innerHTML='<h3>Rückmeldung für den Validierungsdialog</h3>'+
      '<p>Hake oben ab, was in der Aufgabenstellung erfüllt ist. Was offen bleibt (auch bei Kriterien und fachlicher Prüfung), erscheint hier als Textbaustein. Wähle ab, was nicht in die Rückmeldung soll.</p>'+
      '<ul class="fb-list" id="fbList"></ul><p class="fb-empty" id="fbEmpty" hidden>Alle Punkte sind abgehakt.</p>'+
      '<label for="fbText" class="role-label">Text</label><textarea id="fbText" rows="10"></textarea>'+
      '<div class="fb-actions"><button type="button" class="btn" id="fbCopy">Text kopieren</button>'+
      '<button type="button" class="btn secondary" id="fbRegen" hidden>Text neu erzeugen</button><span class="fb-msg" id="fbMsg" role="status"></span></div>'+
      '<p class="hint">Text vor dem Senden prüfen und anpassen. Keine Personendaten.</p>';
    sec.appendChild(box);
  })();
  /**
   * Offene Punkte mit Textbaustein (data-fb) für die Rückmeldung zur Validierung.
   * @returns {HTMLElement[]}
   */
  function fbItems(){ return [].filter.call(document.querySelectorAll('.checklist li[data-fb]'),function(li){ return !li.classList.contains('role-hidden') && !li.querySelector('input').checked; }); }
  /**
   * Setzt den Text der Rückmeldung aus den gewählten Bausteinen zusammen.
   * @returns {string}
   */
  function fbCompose(){
    var lines=fbItems().filter(function(li){return !fbExcluded[li.querySelector('input').dataset.id];}).map(function(li){return '- '+li.dataset.fb;});
    if(!lines.length) return 'Guten Tag\n\nVielen Dank für die Aufgabenstellung. Aus meiner Sicht ist sie vollständig und kann freigegeben werden.\n\nFreundliche Grüsse';
    return 'Guten Tag\n\nVielen Dank für die Aufgabenstellung. Damit sie freigegeben werden kann, bitte ich um folgende Anpassungen:\n\n'+lines.join('\n')+'\n\nBei Fragen melden Sie sich gerne.\n\nFreundliche Grüsse';
  }
  /** Zeigt die Bausteine als Auswahlliste und den zusammengesetzten Text. */
  function renderFeedback(){
    var list=$('fbList'); if(!list) return;
    var items=fbItems(); list.innerHTML='';
    items.forEach(function(li){
      var id=li.querySelector('input').dataset.id, row=document.createElement('li'), lab=document.createElement('label'), cb=document.createElement('input'), sp=document.createElement('span');
      cb.type='checkbox'; cb.checked=!fbExcluded[id]; sp.textContent=li.dataset.fb;
      cb.addEventListener('change',function(){ if(cb.checked) delete fbExcluded[id]; else fbExcluded[id]=true; fbUpdateText(); });
      lab.appendChild(cb); lab.appendChild(sp); row.appendChild(lab); list.appendChild(row);
    });
    $('fbEmpty').hidden=items.length>0;
    fbUpdateText();
  }
  /** Aktualisiert den Text, ausser er wurde von Hand bearbeitet (dann erscheint «Neu erzeugen»). */
  function fbUpdateText(){ if(!$('fbText')) return; if(fbDirty){ $('fbRegen').hidden=false; return; } $('fbText').value=fbCompose(); }
  if($('fbText')) $('fbText').addEventListener('input',function(){ fbDirty=true; });
  if($('fbRegen')) $('fbRegen').addEventListener('click',function(){ fbDirty=false; $('fbRegen').hidden=true; $('fbText').value=fbCompose(); });
  /**
   * Kopiert Text in die Zwischenablage, mit Ausweichlösung für ältere Browser und lokale Dateien.
   * @param {string} text
   * @param {HTMLElement} msgEl Element für die Rückmeldung «Kopiert»
   */
  function copyText(text,msgEl){
    /**
     * Zeigt das Ergebnis des Kopierens an.
     * @param {boolean} ok
     */
    function done(ok){ msgEl.textContent=ok?'Kopiert.':'Kopieren nicht möglich – bitte markieren und mit Ctrl+C kopieren.'; setTimeout(function(){msgEl.textContent='';},4000); }
    if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(text).then(function(){done(true);},function(){done(false);}); }
    else { try{ var ta=document.createElement('textarea'); ta.value=text; document.body.appendChild(ta); ta.select(); var ok=document.execCommand('copy'); ta.remove(); done(ok); }catch(e){ done(false); } }
  }
  if($('fbCopy')) $('fbCopy').addEventListener('click',function(){ copyText($('fbText').value,$('fbMsg')); });

  // ---------- Präsentations-Timer ----------
  var TKEY='ipa-leitfaden-timer';
  var PH_INF=[
    {id:'pres',name:'Präsentation',min:10,max:15,counts:true,hint:'Schriftsprache, keine Fragen'},
    {id:'demo',name:'Demo',min:5,max:10,counts:true,hint:'Empfohlen 5 Minuten; Verständnisfragen erlaubt'},
    {id:'pause',name:'Pause',counts:false,hint:'Zählt nicht zur Gesamtzeit. Ohne Pause einfach weiter.'},
    {id:'fg',name:'Fachgespräch',rest:true,counts:true,hint:'6 Themenkomplexe, vom Allgemeinen ins Detail. Die vF hört zu.'},
    {id:'end',name:'Fertig',counts:false}
  ];
  // EDB: keine eigene Demo (Live-Demo ist Teil der Präsentation); Fachgespräch mit 4 Themenkomplexen
  var PH_EDB=[
    {id:'pres',name:'Präsentation',min:15,max:20,counts:true,hint:'Mundart oder Schriftsprache, keine Fragen; Live-Demo möglich'},
    {id:'pause',name:'Pause',counts:false,hint:'Zählt nicht zur Gesamtzeit. Ohne Pause einfach weiter.'},
    {id:'fg',name:'Fachgespräch',rest:true,counts:true,hint:'4 Themenkomplexe, 30–40 Minuten, Mundart. Die vF hört nur zu.'},
    {id:'end',name:'Fertig',counts:false}
  ];
  // Mediamatik: Live-Demo ist Teil der Präsentation; Fachgespräch mit 4 Themenkomplexen, rund 40 Minuten
  var PH_MED=[
    {id:'pres',name:'Präsentation',min:15,max:20,counts:true,hint:'Mundart oder Hochdeutsch, ohne Unterbruch; Live-Demo möglich'},
    {id:'pause',name:'Pause',counts:false,hint:'Zählt nicht zur Gesamtzeit. Ohne Pause einfach weiter.'},
    {id:'fg',name:'Fachgespräch',rest:true,counts:true,hint:'4 Themenkomplexe, rund 40 Minuten, Mundart. Nur die PEX fragen, die VF schweigt.'},
    {id:'end',name:'Fertig',counts:false}
  ];
  /**
   * Phasen des Präsentationstermins für den Beruf der aktiven IPA (EDB und Mediamatik ohne eigene Demo-Phase).
   * @returns {Object[]} PH_INF, PH_EDB oder PH_MED
   */
  function phases(){ var b=myBeruf(); return b==='edb'?PH_EDB:b==='mm'?PH_MED:PH_INF; }
  /**
   * Position einer Phase nach ihrer Kennung.
   * @param {string} id pres, demo, pause, fg oder end
   * @returns {number} Index oder -1
   */
  function phaseIdx(id){ var ps=phases(); for(var i=0;i<ps.length;i++){ if(ps[i].id===id) return i; } return -1; }
  /**
   * Leerer Timer-Zustand.
   * @returns {{phase:number,running:boolean,startedAt:?number,acc:Object}}
   */
  function tmNew(){ return {phase:0,running:false,startedAt:null,acc:{}}; }
  var tm=(function(){ try{ var s=JSON.parse(localStorage.getItem(TKEY)); if(s&&typeof s.phase==='number'&&s.acc) return s; }catch(e){} return tmNew(); })();
  /** Speichert den Timer-Zustand (übersteht Neuladen und Schliessen). */
  function tmSave(){ try{ localStorage.setItem(TKEY,JSON.stringify(tm)); }catch(e){} }
  /**
   * Aktuelle Zeit in Millisekunden (eigene Funktion, damit Tests die Zeit steuern können).
   * @returns {number}
   */
  function nowMs(){ return Date.now(); }
  /**
   * Gemessene Zeit einer Phase, inklusive laufendem Abschnitt.
   * @param {number} i Index der Phase
   * @returns {number} Millisekunden
   */
  function tmElapsed(i){ var ps=phases(); if(i<0) return 0; if(i>=ps.length) i=ps.length-1; var ph=ps[i]; var v=tm.acc[ph.id]||0; if(i===tm.phase&&tm.running&&tm.startedAt) v+=nowMs()-tm.startedAt; return v; }
  /**
   * Formatiert eine Dauer als mm:ss.
   * @param {number} ms
   * @returns {string}
   */
  function fmtDur(ms){ var s=Math.max(0,Math.floor(ms/1000)); return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'); }
  /**
   * Gesamtzeit ohne Pause.
   * @returns {number} Millisekunden
   */
  function tmTotal(){ var t=0; phases().forEach(function(p,i){ if(p.counts) t+=tmElapsed(i); }); return t; }
  /**
   * Status einer Phase für die Anzeige (läuft, im Rahmen, über der Zeit; beim Fachgespräch: Restzeit bis 60 Minuten).
   * @param {Object} ph Phase
   * @param {number} ms gemessene Zeit
   * @returns {[string,string]} [CSS-Klasse, Text]
   */
  function tmStatus(ph,ms){
    var m=ms/60000;
    if(ph.min!=null){ if(m<ph.min) return ['','läuft · Ziel '+ph.min+'–'+ph.max+' Minuten']; if(m<=ph.max) return ['ok','im Rahmen ('+ph.min+'–'+ph.max+' Min.)']; return ['over','über '+ph.max+' Minuten']; }
    return ['',''];
  }
  /**
   * Kurzurteil für das Ergebnis: unter, im Rahmen, über.
   * @param {Object} ph
   * @param {number} ms
   * @returns {string}
   */
  function verdict(ph,ms){ var m=ms/60000; if(ms<1000) return 'nicht gemessen'; if(m<ph.min) return 'unter '+ph.min+' Min.'; if(m>ph.max) return 'über '+ph.max+' Min.'; return 'im Rahmen'; }
  /** Zeichnet den Timer: aktuelle Phase, Phasenliste, Gesamtzeit, Ergebnis und Timer-Pille. */
  function tmRender(){
    if(tm.phase>=phases().length) tm.phase=phases().length-1;
    var ph=phases()[tm.phase], el=tmElapsed(tm.phase);
    $('tmIpa').textContent='IPA: '+currentName()+' · '+berufKurz()+(BERUFE[myBeruf()].inhalte?'':': Zeiten gelten für Informatiker:in, bitte Vorgaben prüfen');
    var ol=$('tmPhases'); ol.innerHTML='';
    phases().filter(function(p){return p.id!=='end';}).forEach(function(p,i){ var li=document.createElement('li'); if(i===tm.phase) li.className='cur'; else if(i<tm.phase) li.className='done';
      var b=document.createElement('b'); b.textContent=p.name; var s=document.createElement('span'); s.textContent=fmtDur(tmElapsed(i))+(p.min!=null?' · Ziel '+p.min+'–'+p.max:p.rest?' · bis 60 Min. gesamt':' · zählt nicht');
      li.appendChild(b); li.appendChild(s); ol.appendChild(li); });
    $('tmPhase').textContent=ph.name;
    var st=$('tmStatus'), sub=$('tmSub'), clock=$('tmClock');
    if(ph.id==='end'){ clock.textContent=fmtDur(tmTotal()); st.className='tm-status'; st.textContent='Gesamtzeit ohne Pause'; sub.textContent=''; }
    else if(ph.rest){
      // Fachgespräch: Restzeit bis zu den 60 Minuten (ohne Pause)
      var left=3600000-tmTotal();
      clock.textContent=fmtDur(el);
      st.className='tm-status'+(left<0?' over':left<5*60000?' warn':'');
      st.textContent=left>=0?'noch '+fmtDur(left)+' bis 60 Min.':'60 Min. überschritten (+'+fmtDur(-left)+')';
      sub.textContent=ph.hint;
    } else {
      clock.textContent=fmtDur(el); var s2=tmStatus(ph,el); st.className='tm-status'+(s2[0]?' '+s2[0]:''); st.textContent=s2[1]||'läuft'; sub.textContent=ph.hint||'';
    }
    $('tmStart').textContent=tm.running?'Anhalten':(el>0?'Weiter':'Start'); $('tmStart').hidden=ph.id==='end';
    $('tmNext').hidden=ph.id==='end'; $('tmBack').hidden=ph.id!=='end'; if(ph.id!=='end') $('tmNext').textContent=tm.phase===phases().length-2?'Beenden':'Nächste Phase: '+phases()[tm.phase+1].name;
    var tot=tmTotal(), te=$('tmTotal'); te.textContent='Gesamt ohne Pause: '+fmtDur(tot)+' von höchstens 60:00'+(tot>3600000?' · Zeit überschritten':''); te.classList.toggle('over',tot>3600000);
    var sum=$('tmSummary'); sum.hidden=ph.id!=='end';
    if(ph.id==='end'){
      var iP=phaseIdx('pres'), iD=phaseIdx('demo'), iF=phaseIdx('fg'), iPa=phaseIdx('pause');
      $('tmText').value='Präsentationstermin «'+currentName()+'»\n'+
        'Präsentation: '+fmtDur(tmElapsed(iP))+' ('+verdict(phases()[iP],tmElapsed(iP))+')\n'+
        (iD>-1?'Demo: '+fmtDur(tmElapsed(iD))+' ('+verdict(phases()[iD],tmElapsed(iD))+')\n':'')+
        'Fachgespräch: '+fmtDur(tmElapsed(iF))+'\n'+
        'Gesamt ohne Pause: '+fmtDur(tot)+(tot>3600000?' (über 60 Min.)':'')+'; Pause: '+fmtDur(tmElapsed(iPa));
    }
    var pill=$('timerPill'); pill.hidden=!($('timer').hidden&&tm.running); document.body.classList.toggle('pill-on',!pill.hidden); if(!pill.hidden) pill.textContent='Timer · '+phases()[tm.phase].name+' '+fmtDur(el);
  }
  /** Hält die laufende Phase an und schreibt die Zeit gut. */
  function tmPause(){ if(tm.running){ tm.acc[phases()[tm.phase].id]=tmElapsed(tm.phase); tm.running=false; tm.startedAt=null; } }
  $('tmStart').addEventListener('click',function(){ if(tm.running) tmPause(); else { tm.running=true; tm.startedAt=nowMs(); } tmSave(); tmRender(); });
  $('tmNext').addEventListener('click',function(){ var was=tm.running; tmPause(); tm.phase=Math.min(tm.phase+1,phases().length-1);
    if(was&&phases()[tm.phase].id!=='end'){ tm.running=true; tm.startedAt=nowMs(); } tmSave(); tmRender(); });
  $('tmReset').addEventListener('click',function(){ if(tmElapsed(tm.phase)>0||tm.phase>0){ if(!confirm('Timer zurücksetzen? Alle gemessenen Zeiten gehen verloren.')) return; } tm=tmNew(); tmSave(); tmRender(); });
  $('tmCopy').addEventListener('click',function(){ copyText($('tmText').value,$('tmCopyMsg')); });
  var lastFocus=null;
  /** Öffnet den Präsentations-Timer. */
  function openTimer(){ lastFocus=document.activeElement; $('timer').hidden=false; document.body.style.overflow='hidden'; tmRender(); $('tmStart').focus(); }
  /** Schliesst den Timer (er läuft im Hintergrund weiter; unten rechts erscheint die Pille). */
  function closeTimer(){ $('timer').hidden=true; document.body.style.overflow=''; if(document.fullscreenElement) document.exitFullscreen(); tmRender(); if(lastFocus&&lastFocus.focus) lastFocus.focus(); }
  $('tmClose').addEventListener('click',closeTimer);
  $('tmBack').addEventListener('click',closeTimer);
  $('timerPill').addEventListener('click',openTimer);
  $('tmFull').addEventListener('click',function(){ var el=$('timer'); if(document.fullscreenElement) document.exitFullscreen(); else if(el.requestFullscreen) el.requestFullscreen(); });
  document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&!$('timer').hidden&&!document.fullscreenElement) closeTimer(); });
  document.querySelectorAll('[data-open-timer]').forEach(function(a){ a.addEventListener('click',function(e){ e.preventDefault(); openTimer(); if(mq.matches) setMenu(false); }); });
  (function(){ var s6=document.getElementById('schritt-6-praesentation-bewertung-feedback'); if(!s6) return;
    var b=document.createElement('button'); b.type='button'; b.className='btn tool-open screen-only'; b.textContent='Präsentations-Timer öffnen'; b.addEventListener('click',openTimer);
    var anchor=s6.querySelector('.role-note')||s6.querySelector('.sec-tools'); anchor.parentNode.insertBefore(b,anchor.nextSibling); })();
  setInterval(function(){ if(!$('timer').hidden||tm.running) tmRender(); },250);
  tmRender();

  // ---------- Zeiterfassung und Abrechnung ----------
  var RATE=45, KM=0.70;
  // EDB: Pauschalen nach PK21 (Kanton Zürich), derzeit nicht aktiv; in Bern gelten die PEX-Richtlinien V2. Aktivieren mit pauschal:true in BERUFE.edb.
  // (Entschädigungsansätze PK21, 9.12.2026): Pauschalen statt Richtzeiten, kein Stundenansatz im Dokument, keine Autospesen
  var EDB_PAUSCHALE='Pauschalen für EDB: HEX 11 Std., NEX 4 Std. (QV 2027: zusätzlich bis 7 Std. unter «Expertentätigkeit allgemein», wenn die NEX die IPA mitbegleitet), VEX ½ Std. je Beurteilung, höchstens 2 Std. Dazu Reisezeit CHF 30.– pro Std., ÖV 2. Klasse ohne Halbtax und CHF 10.– Nutzungspauschale pro Besuchstag; keine Autospesen. Mehraufwand über 1 Std. vorher bei der CEX beantragen.';
  /** Gelten für die aktive IPA Pauschalen statt Stundenansatz und Richtzeiten (EDB)? */
  function isPauschal(){ return !!BERUFE[myBeruf()].pauschal; }
  var TASKS=[
    {k:'val',  n:'Validierung',                                  lim:{HEX:90},                 travel:false},
    {k:'erst', n:'Erstbesuch',                                   lim:{HEX:60,NEX:60}, limEdb:{HEX:60}, travel:true},
    {k:'zweit',n:'Zweitbesuch bzw. Zwischenbesuch (EDB)',        lim:{HEX:90}, limMed:{HEX:60}, limEdb:{HEX:60,NEX:60}, travel:false},
    {k:'lesen',n:'Bericht lesen, Fachgespräch vorbereiten',      lim:{HEX:540,NEX:540},        travel:false},
    {k:'pres', n:'Präsentation, Fachgespräch, Note',             lim:{HEX:210,NEX:210},        travel:true}
  ];
  /**
   * Aufgabe der Zeiterfassung nach Schlüssel.
   * @param {string} k val, erst, zweit, lesen oder pres
   * @returns {Object} Eintrag aus TASKS
   */
  function taskBy(k){ return TASKS.filter(function(t){return t.k===k;})[0]; }
  /**
   * Zeiteinträge der aktiven IPA (legt die Liste bei Bedarf an).
   * @returns {Object[]}
   */
  function times(){ state.time=state.time||{}; if(!state.time[state.active]) state.time[state.active]=[]; return state.time[state.active]; }
  /**
   * Minuten als h:mm.
   * @param {number} min
   * @returns {string}
   */
  function hm(min){ var h=Math.floor(min/60), m=min%60; return h+':'+String(m).padStart(2,'0'); }
  /**
   * Betrag als «CHF 12.50».
   * @param {number} x
   * @returns {string}
   */
  function chf(x){ return 'CHF '+x.toFixed(2); }
  /**
   * Rundet auf 15 Minuten (kaufmännisch, gemäss Abrechnungsanleitung).
   * @param {number} min
   * @returns {number}
   */
  function round15(min){ return Math.round(min/15)*15; }
  /**
   * Richtzeit einer Aufgabe für die eigenen Rollen und den Beruf: bei mehreren Rollen die höchste; ohne Rolle gilt die HEX-Spalte.
   * Mediamatik: limMed (ein zweiter Besuch zählt wie ein Besuch, bis 1 Std.); EDB: keine Richtzeiten.
   * @param {Object} t Aufgabe
   * @returns {number|null|"na"} Minuten; null = für die Rolle nicht vorgesehen; "na" = für den Beruf keine Richtzeit festgelegt
   */
  function limitFor(t){ if(BERUFE[myBeruf()].richt) return 'na'; var r=myRoles(); if(!r.length) r=['HEX']; var L=(myBeruf()==='mm'&&t.limMed)||(myBeruf()==='edb'&&t.limEdb)||t.lim, v=null; r.forEach(function(x){ if(L[x]!=null) v=Math.max(v||0,L[x]); }); return v; }
  /**
   * Füllt die Aufgabenauswahl und markiert Aufgaben, die für die eigene Rolle nicht vorgesehen sind.
   */
  function fillTasks(){ var s=$('tTask'), cur=s.value; s.innerHTML=''; TASKS.forEach(function(t){ var o=document.createElement('option'); o.value=t.k; o.textContent=t.n+(limitFor(t)==null?' (für deine Rolle nicht vorgesehen)':''); s.appendChild(o); }); if(cur) s.value=cur; }
  /**
   * Heutiges Datum als JJJJ-MM-TT (Standardwert im Formular).
   * @returns {string}
   */
  function isoToday(){ var d=today0(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  $('tDate').value=isoToday();
  $('tTravel').addEventListener('change',function(){ var v=$('tTravel').value; $('tAmtF').hidden=!v; $('tAmtL').textContent=v==='km'?'km':'CHF'; var oevTxt=isPauschal()?'2. Kl. ohne Halbtax':'Halbtax 2. Kl.'; $('tAmt').placeholder=v==='km'?'hin und zurück':oevTxt; $('tAmt').setAttribute('aria-label',v==='km'?'Kilometer hin und zurück':'Betrag CHF, '+oevTxt); });
  document.querySelectorAll('#tQuick [data-add]').forEach(function(b){ b.addEventListener('click',function(){ var tot=(+$('tH').value||0)*60+(+$('tM').value||0)+(+b.dataset.add); $('tH').value=Math.floor(tot/60); $('tM').value=tot%60; }); });
  /**
   * Kurze Rückmeldung unter dem Formular (3,5 Sekunden).
   * @param {string} t
   */
  function tMsg(t){ $('tMsg').textContent=t; setTimeout(function(){ if($('tMsg').textContent===t) $('tMsg').textContent=''; },3500); }
  /**
   * Fügt einen Zeiteintrag hinzu, speichert und aktualisiert Anzeige und Banner.
   * @param {Object} e {date,task,min,travel,chf,km,note}
   */
  function addTime(e){ times().push(e); save(); renderTimes(); renderPlan(); }
  $('tAdd').addEventListener('click',function(){
    var min=Math.max(0,Math.round((+$('tH').value||0)*60+(+$('tM').value||0)));
    var tr=$('tTravel').value, amt=Math.max(0,+$('tAmt').value||0);
    if(!min&&!tr){ tMsg('Bitte eine Dauer oder eine Reise erfassen.'); return; }
    addTime({id:'t'+Date.now(),date:/^\d{4}-\d{2}-\d{2}$/.test($('tDate').value)?$('tDate').value:isoToday(),task:$('tTask').value,min:min,
      note:$('tNote').value.trim().slice(0,120),travel:tr,chf:tr==='oev'?amt:0,km:tr==='km'?amt:0});
    $('tH').value=0; $('tM').value=0; $('tNote').value=''; $('tTravel').value=''; $('tAmt').value=''; $('tAmtF').hidden=true;
    tMsg('Erfasst.');
  });
  /**
   * Datum kurz für die Liste, z. B. «14.10.».
   * @param {string} s JJJJ-MM-TT
   * @returns {string}
   */
  function fmtDay(s){ var d=parse(s); return d?d.getDate()+'.'+(d.getMonth()+1)+'.':''; }
  /**
   * Reise als Text, z. B. «ÖV CHF 12.40» oder «38 km».
   * @param {Object} e
   * @returns {string}
   */
  function travelText(e){ return e.travel==='oev'?('ÖV '+chf(e.chf)):e.travel==='km'?(e.km+' km'):''; }
  /**
   * Fasst die Einträge pro Aufgabe zusammen: Summe, auf 15 Minuten gerundet, Richtzeit, Spesen, Kommentare.
   * @returns {{rows:Object[],total:number,chfSum:number}}
   */
  function summary(){
    var list=times(), rows=TASKS.map(function(t){
      var es=list.filter(function(e){return e.task===t.k;}).sort(function(a,b){return a.date<b.date?-1:1;});
      var raw=es.reduce(function(s,e){return s+e.min;},0), r=round15(raw), lim=limitFor(t);
      var notes=es.filter(function(e){return e.note;}).map(function(e){return fmtDay(e.date)+' '+e.note;});
      return {t:t,raw:raw,rounded:r,lim:lim,notes:notes,count:es.length};
    });
    var oev=list.reduce(function(s,e){return s+(e.travel==='oev'?e.chf:0);},0), km=list.reduce(function(s,e){return s+(e.travel==='km'?e.km:0);},0);
    var mins=rows.reduce(function(s,r){return s+r.rounded;},0);
    return {rows:rows,oev:oev,km:km,kmChf:km*KM,mins:mins,pay:mins/60*RATE};
  }
  /**
   * Erzeugt ein Element mit Klasse und Text (Kurzform für die Tabellen).
   * @param {string} tag
   * @param {string} cls
   * @param {string} [txt]
   * @returns {HTMLElement}
   */
  function el(tag,cls,txt){ var e=document.createElement(tag); if(cls) e.className=cls; if(txt!=null) e.textContent=txt; return e; }
  /** Zeichnet Liste und Zusammenfassung der Zeiterfassung. */
  function renderTimes(){
    fillTasks();
    var list=times().slice().sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:0;}), box=$('tList'), sbox=$('tSum');
    box.innerHTML=''; sbox.innerHTML='';
    $('zeit').classList.toggle('has-times',list.length>0);
    if(!list.length){ box.appendChild(el('p','t-empty','Noch keine Zeit erfasst.')); return; }
    var wrap=el('div','table-wrap'), tb=el('table','t-entries'), th=el('thead'), hr=el('tr');
    ['Datum','Aufgabe','Dauer','Reise','Kommentar',''].forEach(function(h,i){ var c=el('th',i===2?'num':'',h); if(i===5) c.innerHTML='<span class="sr-only">Löschen</span>'; hr.appendChild(c); });
    th.appendChild(hr); tb.appendChild(th); var bd=el('tbody');
    list.forEach(function(e){
      var tr=el('tr'); tr.appendChild(el('td','',fmtDay(e.date))); tr.appendChild(el('td','',(taskBy(e.task)||{n:'?'}).n));
      tr.appendChild(el('td','num',e.min?hm(e.min):'–')); tr.appendChild(el('td','',travelText(e)||'–')); tr.appendChild(el('td','',e.note||''));
      var td=el('td'), b=el('button','t-del','×'); b.type='button'; b.setAttribute('aria-label','Eintrag löschen');
      b.addEventListener('click',function(){ if(!confirm('Eintrag löschen?')) return; var arr=times(); arr.splice(arr.indexOf(e),1); save(); renderTimes(); renderPlan(); });
      td.appendChild(b); tr.appendChild(td); bd.appendChild(tr);
    });
    tb.appendChild(bd); wrap.appendChild(tb); box.appendChild(wrap);
    var S=summary();
    sbox.appendChild(el('h3','','Zusammenfassung für PkOrg'));
    var w2=el('div','table-wrap'), t2=el('table','t-sum'), h2=el('thead'), r2=el('tr');
    ['Aufgabe','Erfasst','Für PkOrg','Richtzeit','Status'].forEach(function(h,i){ r2.appendChild(el('th',i>0&&i<4?'num':'',h)); }); h2.appendChild(r2); t2.appendChild(h2);
    var b2=el('tbody');
    S.rows.filter(function(r){return r.count;}).forEach(function(r){
      var tr=el('tr'); tr.appendChild(el('td','',r.t.n)); tr.appendChild(el('td','num',hm(r.raw))); tr.appendChild(el('td','num',hm(r.rounded)+' Std.'));
      tr.appendChild(el('td','num',(r.lim==null||r.lim==='na')?'–':'bis '+hm(r.lim)+(r.t.travel?' + Reise':'')));
      tr.appendChild(r.lim==='na'?el('td','t-na',BERUFE[myBeruf()].richt):r.lim==null?el('td','t-na','für deine Rolle nicht vorgesehen'):r.rounded>r.lim?el('td','t-over','über Richtzeit: nur nach Absprache mit der CEX'):el('td','t-ok','im Rahmen'));
      b2.appendChild(tr);
    });
    t2.appendChild(b2);
    var ft=el('tfoot'), f1=el('tr');
    f1.appendChild(el('td','','Total')); f1.appendChild(el('td','')); f1.appendChild(el('td','num',hm(S.mins)+' Std.')); f1.appendChild(el('td','num',isPauschal()?'–':chf(S.pay))); f1.appendChild(el('td','',isPauschal()?'Pauschale, siehe unten':'à CHF '+RATE+'.– pro Stunde'));
    ft.appendChild(f1);
    if(S.oev||S.km){ var f2=el('tr'); f2.appendChild(el('td','','Reisespesen')); f2.appendChild(el('td','')); f2.appendChild(el('td','num',(S.km?S.km+' km':'')+(S.km&&S.oev?' · ':'')+(S.oev?'ÖV':'')));
      f2.appendChild(el('td','num',chf(S.oev+S.kmChf))); f2.appendChild(el('td','',S.km?'Auto à CHF –.70/km':'')); ft.appendChild(f2); }
    t2.appendChild(ft); w2.appendChild(t2); sbox.appendChild(w2);
    if(isPauschal()) sbox.appendChild(el('p','hint t-pauschal',EDB_PAUSCHALE));
    var P=computePlan(meta()), act=el('div','t-actions screen-only'), cb=el('button','btn','Für PkOrg kopieren'), msg=el('span','fb-msg'); cb.type='button'; msg.setAttribute('role','status');
    cb.addEventListener('click',function(){ copyText(pkText(),msg); }); act.appendChild(cb); act.appendChild(msg);
    sbox.appendChild(act);
    var hint=el('p','hint','Gerundet wird pro Aufgabe auf die nächsten 15 Minuten. Betrag nur zur Orientierung; massgebend ist PkOrg.'+(P.err?'':' Einreichen nach Abschluss, spätestens '+f(P.abr)+'.'));
    sbox.appendChild(hint);
  }
  /**
   * Text zum Übertragen in PkOrg: eine Zeile pro Aufgabe mit gerundeter Zeit und Kommentar.
   * @returns {string}
   */
  function pkText(){
    var S=summary(), r=myRoles(), L=['Abrechnung '+currentName()+(r.length?' ('+r.join(' / ')+')':'')];
    S.rows.filter(function(x){return x.count;}).forEach(function(x){ L.push(x.t.n+': '+hm(x.rounded)+' Std.'+(x.notes.length?' – '+x.notes.join('; '):'')+(typeof x.lim==='number'&&x.rounded>x.lim?' [über Richtzeit, Mehrzeit begründen]':'')); });
    if(S.oev||S.km) L.push('Reisespesen: '+[S.oev?'ÖV '+chf(S.oev):'',S.km?S.km+' km Auto ('+chf(S.kmChf)+')':''].filter(Boolean).join(', '));
    L.push(isPauschal()?('Total: '+hm(S.mins)+' Std. (EDB: Abrechnung über die Pauschalen)'+(S.oev?' + ÖV '+chf(S.oev):'')):('Total: '+hm(S.mins)+' Std. ('+chf(S.pay)+')'+((S.oev||S.km)?' + Spesen '+chf(S.oev+S.kmChf):'')));
    return L.join('\n');
  }
  // Timer-Ergebnis in die Zeiterfassung übernehmen
  (function(){ var b=document.createElement('button'); b.type='button'; b.className='btn secondary'; b.id='tmToTime'; b.textContent='In Zeiterfassung übernehmen';
    $('tmCopy').parentNode.insertBefore(b,$('tmCopyMsg'));
    b.addEventListener('click',function(){ var all=0; phases().forEach(function(p,i){ if(p.id!=='end') all+=tmElapsed(i); });
      var min=Math.max(15,round15(Math.round(all/60000)));
      addTime({id:'t'+Date.now(),date:isoToday(),task:'pres',min:min,note:'Präsentationstermin (gemessen; Bewertung danach ergänzen)',travel:'',chf:0,km:0});
      $('tmCopyMsg').textContent='Übernommen: '+hm(min)+' Std. bei «Präsentation, Fachgespräch, Note».'; }); })();

  // ---------- Alle Häkchen der aktiven IPA zurücksetzen (mit Warnung und Rückgängig) ----------
  var undoTimer=null;
  $('resetAll').addEventListener('click',function(){
    var c=checks(), n=Object.keys(c).length, msg=$('resetMsg');
    if(!n){ msg.textContent='Bei dieser IPA ist nichts abgehakt.'; return; }
    if(!confirm('Achtung: Alle '+n+' Häkchen von «'+currentName()+'» werden entfernt.\n\nTermine, Rolle und Zeiterfassung bleiben erhalten. Tipp: vorher «Sicherung speichern».\n\nFortfahren?')) return;
    var prev=JSON.parse(JSON.stringify(c)), pid=state.active;
    state.checks[pid]={}; save(); applyChecks(); renderPlan();
    msg.textContent=n+' Häkchen entfernt.';
    var u=document.createElement('button'); u.type='button'; u.className='undo-btn'; u.textContent='Rückgängig'; msg.appendChild(u);
    u.addEventListener('click',function(){ state.checks[pid]=prev; save(); applyChecks(); renderPlan(); msg.textContent='Wiederhergestellt.'; clearTimeout(undoTimer); undoTimer=setTimeout(function(){msg.textContent='';},3000); });
    clearTimeout(undoTimer); undoTimer=setTimeout(function(){ msg.textContent=''; },15000);
  });

  // ---------- Stand dieser IPA drucken (nur Ausgefülltes) ----------
  /**
   * Baut den Druck «Stand dieser IPA» bzw. «Abschlussstand» zusammen.
   * @param {{t:boolean,z:boolean,c:boolean,mode:"all"|"open"|"done"}} o Termine, Zeiterfassung, Checklisten und welche Punkte
   */
  function prepareIpaPrint(o){
    var area=$('printArea'), wrap=document.createElement('div'); wrap.className='pr';
    /**
     * Hängt eine Überschrift oder einen Absatz an den Druckbereich an.
     * @param {string} tag
     * @param {string} txt
     * @returns {HTMLElement}
     */
    function h(tag,txt){ var e=document.createElement(tag); e.textContent=txt; wrap.appendChild(e); return e; }
    if(o.t){ h('h3','Termine'); var rows=window.__planRows||[];
      if(rows.length){ var tw=document.createElement('div'); tw.className='table-wrap'; var tb=document.createElement('table'); tb.innerHTML='<thead><tr><th>Termin</th><th>Datum</th></tr></thead>';
        var bd=document.createElement('tbody'); rows.forEach(function(r){ var tr=document.createElement('tr'), a=document.createElement('td'), b=document.createElement('td'); a.textContent=r.w; b.textContent=r.d; tr.appendChild(a); tr.appendChild(b); bd.appendChild(tr); });
        tb.appendChild(bd); tw.appendChild(tb); wrap.appendChild(tw); }
      else h('p','Noch keine Daten eingetragen.').className='pr-empty'; }
    if(o.z){ h('h3','Zeiterfassung und Abrechnung');
      if(times().length){ wrap.appendChild($('tList').cloneNode(true)); var s=$('tSum').cloneNode(true); var hh=s.querySelector('h3'); if(hh) hh.remove(); wrap.appendChild(s); }
      else h('p','Noch keine Zeit erfasst.').className='pr-empty'; }
    if(o.c){ var lab={all:'',open:' (nur offene Punkte)',done:' (nur erledigte Punkte)'}[o.mode]; h('h3','Checklisten'+lab); var any=false;
      document.querySelectorAll('main section.sec').forEach(function(sec){
        var lis=[].filter.call(sec.querySelectorAll('.checklist li'),function(li){ return !li.classList.contains('role-hidden'); });
        if(!lis.length) return;
        var done=lis.filter(function(li){return li.querySelector('input').checked;}).length;
        var pick=lis.filter(function(li){ var c=li.querySelector('input').checked; return o.mode==='all'||(o.mode==='open'?!c:c); });
        if(!pick.length) return; any=true;
        var tt=sec.querySelector('.sec-title'), h4=h('h4',tt?tt.textContent:''), sp=document.createElement('span'), ws=winState[sec.id]; sp.className='pr-count'; sp.textContent=' · '+done+' von '+lis.length+' erledigt'+(ws?' · bis '+f(ws.to)+(ws.status==='late'?' (überfällig)':''):''); h4.appendChild(sp);
        var ul=document.createElement('ul'); ul.className='checklist';
        pick.forEach(function(li){ var n=document.createElement('li'), l=document.createElement('label'), i=document.createElement('input'), s=document.createElement('span');
          i.type='checkbox'; i.checked=li.querySelector('input').checked; if(i.checked) i.setAttribute('checked',''); i.disabled=true; s.innerHTML=li.querySelector('span').innerHTML;
          l.appendChild(i); l.appendChild(s); n.appendChild(l); ul.appendChild(n); });
        wrap.appendChild(ul); });
      if(!any) h('p',o.mode==='open'?'Keine offenen Punkte.':o.mode==='done'?'Noch nichts erledigt.':'Keine Punkte.').className='pr-empty'; }
    var r=myRoles();
    area.innerHTML='<table class="pa"><thead><tr><td><div class="pa-head"><strong>Stand der IPA</strong><span>IPA: '+esc(currentName())+' · '+esc(berufKurz())+(r.length?' · Rolle: '+esc(rolesText()):'')+' · gedruckt am '+esc(f(today0()))+'</span></div></td></tr></thead><tbody><tr><td></td></tr></tbody></table>';
    area.querySelector('tbody td').appendChild(wrap);
    document.body.classList.add('print-part'); document.body.classList.remove('print-blank');
  }
  window.__prepareIpaPrint=prepareIpaPrint;
  var pdLast=null;
  /** Aktualisiert im Druckdialog die Seitenschätzung und den Zustand des Druckknopfs. */
  function pdUpdate(){ var c=$('pdC').checked; [].forEach.call(document.querySelectorAll('#pdModeF input'),function(i){i.disabled=!c;});
    $('pdGo').disabled=!($('pdT').checked||$('pdZ').checked||c);
    var r=myRoles(), info=[]; info.push(r.length?'Es erscheinen nur Punkte deiner Rolle ('+rolesText()+').':'Keine Rolle gewählt: Es erscheinen alle Punkte.');
    if(!(window.__planRows||[]).length) info.push('Termine: noch keine Daten eingetragen.');
    if(!times().length) info.push('Zeiterfassung: noch nichts erfasst.');
    $('pdInfo').textContent=info.join(' '); }
  /**
   * Öffnet den Druckdialog (gleiche Auswahl für «Stand dieser IPA» und «Abschlussstand»).
   * @param {string} [title] Titel des Dialogs
   */
  function openPd(title){ pdLast=document.activeElement; $('pdlg-h').textContent=title||'Stand dieser IPA drucken'; $('pdlgIpa').textContent='IPA: '+currentName(); $('pdlg').hidden=false; pdUpdate(); $('pdT').focus(); }
  /** Schliesst den Druckdialog und gibt den Fokus zurück. */
  function closePd(){ $('pdlg').hidden=true; if(pdLast&&pdLast.focus) pdLast.focus(); }
  $('printIpaBtn').addEventListener('click',function(){ openPd(); });
  ['pdT','pdZ','pdC'].forEach(function(id){ $(id).addEventListener('change',pdUpdate); });
  $('pdCancel').addEventListener('click',closePd);
  $('pdlg').addEventListener('click',function(e){ if(e.target===$('pdlg')) closePd(); });
  document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&!$('pdlg').hidden) closePd(); });
  $('pdGo').addEventListener('click',function(){
    var m=document.querySelector('#pdModeF input:checked').value;
    closePd(); prepareIpaPrint({t:$('pdT').checked,z:$('pdZ').checked,c:$('pdC').checked,mode:m}); window.print(); });

  // ---------- Zeitfenster pro Schritt ----------
  /**
   * Tag vor einem Datum (Hilfsfunktion für WINDOWS).
   * @param {Date} d
   * @returns {Date}
   */
  function dayBefore(d){ return addDays(d,-1); }
  // Zeitfenster pro Schritt: Regel (immer sichtbar) und, sobald IPA-Daten eingetragen sind, konkrete Daten mit Status
  var WINDOWS=[
    {sid:'schritt-0-vorbereitung', rule:'vor der Validierung, einmal pro IPA-Runde', to:function(P){return dayBefore(P.st);}},
    {sid:'schritt-1-validierung', rule:'vor dem Start, bis zur Freigabe durch die VEX (nur HEX)', to:function(P){return dayBefore(P.st);}},
    {sid:'schritt-2-kontakt-und-termine', rule:'nach der Freigabe, vor dem 1. IPA-Tag', to:function(P){return dayBefore(P.st);}},
    {sid:'schritt-3-erstbesuch', rule:function(R){return R.erstRule;}, from:function(P){return P.st;}, to:function(P){return P.d2;}},
    {sid:'schritt-4-zweitbesuch', rule:function(R){return R.zRule;}, from:function(P){return P.d5||P.st;}, to:function(P){return (P.d7&&P.d7<=P.en)?P.d7:P.en;}},
    {sid:'schritt-5-dokumentation-lesen-und-vorbereiten', rule:'nach der Abgabe bis zur Präsentation', from:function(P){return addDays(P.en,1);}, to:function(P){return dayBefore(P.pr||P.p2);}},
    {sid:'schritt-6-praesentation-bewertung-feedback', rule:function(R){return R.presRule;}, from:function(P){return P.pr||P.p1;}, to:function(P){return P.pr||P.p2;}},
    {sid:'schritt-7-abrechnung-und-abschluss', rule:'nach Abschluss der IPA, spätestens 31. März bzw. 15. Juli', from:function(P){return P.pr||P.p2;}, to:function(P){return P.abr;}}
  ];
  var winState={};
  WINDOWS.forEach(function(w){ var sec=document.getElementById(w.sid); if(!sec) return;
    var p=document.createElement('p'); p.className='sec-when'; p.id='when-'+w.sid;
    var anchor=sec.querySelector('.sec-tools')||sec.querySelector('h2'); anchor.parentNode.insertBefore(p,anchor.nextSibling); });
  /**
   * Zeigt pro Schritt das Zeitfenster mit Regel, Daten und Status (erledigt, jetzt dran, überfällig, ab …) und markiert überfällige Schritte in der Navigation.
   */
  function renderWindows(){
    var P=computePlan(meta()), t=today0(); winState={};
    WINDOWS.forEach(function(w){
      var el=document.getElementById('when-'+w.sid); if(!el) return; el.innerHTML='';
      var lb=document.createElement('span'); lb.innerHTML='<b>Zeitfenster:</b> '; lb.appendChild(document.createTextNode(typeof w.rule==='function'?w.rule(rulesFor(myBeruf())):w.rule)); el.appendChild(lb);
      var link=document.querySelector('[data-nav="'+w.sid+'"]'); if(link) link.classList.remove('late');
      if(P.err) return;
      var from=w.from?w.from(P):null, to=w.to(P), tot=relCount(w.sid), open=openCount(w.sid);
      var d=document.createElement('span'); d.textContent='· '+(from&&+from!==+to?f(from)+' bis '+f(to):'bis '+f(to)); el.appendChild(d);
      if(!tot||isClosed(state.active)) return;
      var chip=document.createElement('span'), st;
      if(!open) st=['done','erledigt'];
      else if(t>to) st=['late','überfällig'];
      else if(!from||t>=from) st=['now','jetzt dran'];
      else st=['later','ab '+f(from)];
      chip.className='chip '+st[0]; chip.textContent=st[1]; el.appendChild(chip);
      winState[w.sid]={to:to,status:st[0]};
      if(st[0]==='late'&&link) link.classList.add('late');
    });
  }

  // ---------- Nach oben zum Start ----------
  /**
   * Springt zum Seitenanfang (ohne Animation, wenn reduzierte Bewegung gewünscht ist).
   * @param {Event} e
   */
  function goTop(e){ if(e) e.preventDefault();
    var smooth=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({top:0,behavior:smooth?'smooth':'auto'});
    var m=$('inhalt-start'); if(m&&m.focus) m.focus({preventScroll:true});
    if(history.replaceState) history.replaceState(null,'',location.pathname+location.search);
    if(mq.matches) setMenu(false); }
  $('toTop').addEventListener('click',goTop);
  $('homeLink').addEventListener('click',goTop);
  /** Zeigt «↑ Start» erst nach 600 Pixeln Scrollen. */
  function toggleTop(){ $('toTop').hidden=window.scrollY<600; }
  window.addEventListener('scroll',toggleTop,{passive:true}); toggleTop();

  // ---------- Abkürzungen: Antippen zeigt die Erklärung, ohne das Häkchen umzuschalten ----------
  document.querySelectorAll('abbr[title]').forEach(function(a){ a.addEventListener('click',function(e){ if(a.closest('label')){ e.preventDefault(); } a.focus(); }); });

  // ---------- Suche (Ctrl+K) ----------
  /**
   * Normalisiert Text für die Suche: klein, ohne Akzente, einfache Leerzeichen.
   * @param {string} s
   * @returns {string}
   */
  function norm(s){ return (s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim(); }
  var sIndex=null;
  /**
   * Baut beim ersten Öffnen den Suchindex aus Überschriften, Absätzen, Listen und Tabellen (ohne Karte «Meine IPA»).
   */
  function buildIndex(){
    sIndex=[];
    document.querySelectorAll('main section.sec').forEach(function(sec){
      if(sec.closest('.cockpit')) return;
      var tt=sec.querySelector('.sec-title'), where=tt?tt.textContent:'';
      sec.querySelectorAll('h2 .sec-title, h3, p, li, td').forEach(function(el){
        if(el.closest('.sec-tools')||el.closest('.fb-box')||el.closest('#tSum')||el.closest('#tList')||el.closest('.dates')) return;
        if(el.tagName==='P'&&el.closest('li,td')) return;
        if(el.tagName==='LI'&&el.querySelector('li')) return;
        var tx=el.textContent.replace(/\s+/g,' ').trim(); if(tx.length<2) return;
        sIndex.push({el:el,sec:sec,where:where,text:tx,n:norm(tx)});
      });
    });
  }
  var sSel=0, sHits=[];
  /**
   * Maskiert Text für HTML (Variante der Suche).
   * @param {string} s
   * @returns {string}
   */
  function esc2(s){ var d=document.createElement('div'); d.textContent=s; return d.innerHTML; }
  /**
   * Ausschnitt rund um den ersten Treffer, mit hervorgehobenen Suchwörtern.
   * @param {string} text
   * @param {string[]} words normalisierte Suchwörter
   * @returns {string} HTML
   */
  function snippet(text,words){
    var low=norm(text), i=low.indexOf(words[0]); var start=Math.max(0,i-40); if(start>0){ var sp=text.indexOf(' ',start); if(sp>-1&&sp<i) start=sp+1; } var cut=text.slice(start,start+160);
    var h=esc2((start>0?'… ':'')+cut+(start+160<text.length?' …':''));
    words.forEach(function(w){ if(w.length<2) return; var re=new RegExp('('+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','gi'); h=h.replace(re,'<mark>$1</mark>'); });
    return h;
  }
  /** Sucht im Index (alle Wörter müssen vorkommen) und zeigt höchstens 30 Treffer. */
  function runSearch(){
    if(!sIndex) buildIndex();
    var q=norm($('srchInput').value), list=$('srchList'); list.innerHTML=''; sHits=[]; sSel=0;
    if(q.length<2){ list.innerHTML='<p class="srch-empty">Mindestens zwei Zeichen eingeben.</p>'; return; }
    var words=q.split(' ');
    sHits=sIndex.filter(function(it){ var li=it.el.closest('li'); if(li&&li.classList.contains('role-hidden')) return false; if(it.el.closest('.beruf-off')) return false; return words.every(function(w){return it.n.indexOf(w)>-1;}); })
      .sort(function(a,b){ var ah=/^H[23]$/.test(a.el.tagName)||a.el.classList.contains('sec-title')?0:1, bh=/^H[23]$/.test(b.el.tagName)||b.el.classList.contains('sec-title')?0:1; return ah-bh; }).slice(0,40);
    if(!sHits.length){ list.innerHTML='<p class="srch-empty">Keine Treffer.</p>'; return; }
    sHits.forEach(function(h,i){
      var li=document.createElement('li'); li.setAttribute('role','option'); if(i===0) li.className='sel';
      li.innerHTML='<span class="s-where"></span><span class="s-text">'+snippet(h.text,words)+'</span>';
      li.querySelector('.s-where').textContent=h.where;
      li.addEventListener('click',function(){ goHit(i); }); list.appendChild(li); });
  }
  /** Markiert den ausgewählten Treffer und scrollt ihn in den sichtbaren Bereich. */
  function markSel(){ [].forEach.call($('srchList').children,function(li,i){ li.classList.toggle('sel',i===sSel); if(i===sSel) li.scrollIntoView({block:'nearest'}); }); }
  /**
   * Springt zu einem Treffer, klappt Nachschlageteile auf und lässt die Stelle kurz aufleuchten.
   * @param {number} i Index des Treffers
   */
  function goHit(i){
    var h=sHits[i]; if(!h) return; closeSearch();
    if(h.sec.classList.contains('collapsible')) setOpen(h.sec,true);
    var li=h.el.closest('li'); if(li&&li.classList.contains('is-done')&&document.body.classList.contains('only-open')) setHideDone(false);
    if(mq.matches) setMenu(false);
    var target=h.el.closest('li,tr')||h.el;
    target.scrollIntoView({block:'center',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    target.classList.remove('hit-flash'); void target.offsetWidth; target.classList.add('hit-flash');
  }
  var sLast=null;
  /** Öffnet die Suche (Ctrl+K bzw. ⌘K). */
  function openSearch(){ sLast=document.activeElement; $('srch').hidden=false; $('srchInput').value=''; runSearch(); $('srchInput').focus(); }
  /** Schliesst die Suche und gibt den Fokus zurück. */
  function closeSearch(){ $('srch').hidden=true; if(sLast&&sLast.focus) sLast.focus({preventScroll:true}); }
  $('srchInput').addEventListener('input',runSearch);
  $('srchInput').addEventListener('keydown',function(e){
    if(e.key==='ArrowDown'){ e.preventDefault(); if(sHits.length){ sSel=Math.min(sSel+1,sHits.length-1); markSel(); } }
    else if(e.key==='ArrowUp'){ e.preventDefault(); if(sHits.length){ sSel=Math.max(sSel-1,0); markSel(); } }
    else if(e.key==='Enter'){ e.preventDefault(); goHit(sSel); } });
  $('srchClose').addEventListener('click',closeSearch);
  $('srch').addEventListener('click',function(e){ if(e.target===$('srch')) closeSearch(); });
  document.addEventListener('keydown',function(e){
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){ e.preventDefault(); if($('srch').hidden) openSearch(); else closeSearch(); }
    else if(e.key==='Escape'&&!$('srch').hidden) closeSearch(); });
  document.querySelectorAll('[data-open-search]').forEach(function(b){ b.addEventListener('click',openSearch); });
  $('searchKbd').textContent=/Mac|iPhone|iPad/.test(navigator.platform||'')?'⌘K':'Ctrl K';

  // ---------- IPA abschliessen, wieder öffnen, lokale Daten löschen ----------
  var KEEP_DAYS=90;   // Erinnerung zum Löschen abgeschlossener IPAs (Datensparsamkeit)
  (function(){ var sec=document.getElementById('schritt-7-abrechnung-und-abschluss'); if(!sec) return;
    var box=document.createElement('div'); box.className='close-box screen-only'; box.id='closeBox';
    box.innerHTML='<h3 id="closeTitle"></h3><p id="closeText"></p><div class="fb-actions" id="closeActions"></div><p class="fb-msg" id="closeMsg" role="status"></p>';
    sec.appendChild(box); })();
  /**
   * Erzeugt einen Knopf mit Klickfunktion.
   * @param {string} txt
   * @param {string} cls
   * @param {Function} fn
   * @returns {HTMLButtonElement}
   */
  function btn(txt,cls,fn){ var b=document.createElement('button'); b.type='button'; b.className=cls; b.textContent=txt; b.addEventListener('click',fn); return b; }
  /**
   * Löscht die lokalen Daten einer abgeschlossenen IPA (nach Warnung).
   * @param {string} pid
   */
  function deleteIpa(pid){
    var p=state.profiles.filter(function(x){return x.id===pid;})[0]; if(!p) return;
    if(!confirm('Alle lokalen Daten von «'+p.name+'» löschen (Häkchen, Termine, Zeiten)? Das lässt sich nicht rückgängig machen.\n\nTipp: vorher «Sicherung speichern», falls du die Daten noch brauchst.')) return;
    delete state.checks[pid]; if(state.meta) delete state.meta[pid]; if(state.time) delete state.time[pid];
    state.profiles=state.profiles.filter(function(x){return x.id!==pid;});
    if(!state.profiles.length){ state.profiles=[{id:'p'+Date.now(),name:'IPA 1'}]; state.checks[state.profiles[0].id]={}; }
    if(state.active===pid||!state.profiles.some(function(x){return x.id===state.active;})) state.active=(state.profiles.filter(function(x){return !isClosed(x.id);})[0]||state.profiles[0]).id;
    save(); renderProfiles(); applyChecks(); loadPlanner();
  }
  /**
   * Bereich «IPA abschliessen» in Schritt 7: Abschlussstand drucken, Sicherung speichern, abschliessen bzw. wieder öffnen.
   */
  function renderClose(){
    if(!$('closeBox')) return;
    var closed=isClosed(state.active), act=$('closeActions'); act.innerHTML=''; $('closeBox').classList.toggle('closed',closed);
    if(!closed){
      $('closeTitle').textContent='IPA abschliessen';
      $('closeText').textContent='Ist die Abrechnung eingereicht, schliesst du «'+currentName()+'» hier ab. Sie verschwindet aus der Übersicht und steht in der Auswahl unter «Abgeschlossen». Häkchen, Termine und Zeiten bleiben erhalten, bis du sie löschst. Tipp: vorher den Abschlussstand drucken und eine Sicherung speichern.';
      act.appendChild(btn('Abschlussstand drucken …','btn secondary',function(){ openPd('Abschlussstand drucken'); }));
      act.appendChild(btn('Sicherung speichern','save-btn inline',function(){ $('exportBtn').click(); }));
      act.appendChild(btn('IPA abschliessen','btn',function(){
        if(!confirm('«'+currentName()+'» abschliessen?\n\nDie IPA verschwindet aus der Übersicht und lässt sich jederzeit wieder öffnen.')) return;
        meta().closed=isoToday(); save(); renderProfiles(); loadPlanner(); $('closeMsg').textContent='Abgeschlossen.'; }));
    } else {
      var d=parse(meta().closed), days=Math.floor((today0()-d)/864e5);
      $('closeTitle').textContent='Abgeschlossen am '+f(d);
      $('closeText').textContent='Diese IPA ist abgeschlossen. Aus Datenschutzgründen: Lösche die lokalen Daten, sobald du sie nicht mehr brauchst. Nach '+KEEP_DAYS+' Tagen erinnert dich die Seite daran'+(days>0?' (heute Tag '+days+')':'')+'.';
      act.appendChild(btn('Wieder öffnen','btn secondary',function(){ delete meta().closed; save(); renderProfiles(); loadPlanner(); }));
      act.appendChild(btn('Lokale Daten löschen','danger-btn',function(){ deleteIpa(state.active); }));
    }
  }
  /** Erinnert in der Seitenleiste daran, abgeschlossene IPAs nach 90 Tagen zu löschen. */
  function renderRetention(){
    var el=$('retention'); if(!el) return; el.innerHTML='';
    var old=state.profiles.filter(function(p){ var m=(state.meta||{})[p.id]; return m&&m.closed&&(today0()-parse(m.closed))/864e5>=KEEP_DAYS; });
    el.hidden=!old.length;
    old.forEach(function(p){ var d=Math.floor((today0()-parse(state.meta[p.id].closed))/864e5);
      var s=document.createElement('span'); s.textContent='«'+p.name+'» ist seit '+d+' Tagen abgeschlossen.'; el.appendChild(s);
      el.appendChild(btn('Lokale Daten löschen','',function(){ deleteIpa(p.id); })); });
  }

  // ---------- Einführung beim ersten Öffnen ----------
  var TOURKEY='ipa-leitfaden-einfuehrung';
  var TOUR=[
    {h:'Willkommen',t:'Diese Seite führt dich in acht Schritten durch die IPA: abhaken, Termine sehen, Zeit erfassen. Alles bleibt in deinem Browser, nichts wird gesendet.'},
    {h:'IPA anlegen',t:'Lege mit «Neu» für jede IPA ein eigenes Profil an. Verwende nur ein Kürzel wie «IPA 2027-A», keine Namen von Kandidat:innen. Oben in der IPA-Leiste siehst und wechselst du die aktive IPA.',sel:'#addProfile'},
    {h:'Beruf wählen',t:'Oben in der Karte «Meine IPA» wählst du den Beruf: Informatik Plattformentwicklung oder EDB. Davon hängen Fristen, Prüfpunkte und Richtzeiten ab.',sel:'#berufBox'},
    {h:'Rolle wählen',t:'Wähle direkt unter dem Beruf, ob du in dieser IPA HEX oder NEX bist. Dann siehst du nur deine Punkte und Termine.',sel:'#ipaSettings'},
    {h:'Termine eintragen',t:'Trage in der Karte «Meine IPA» den ersten und den letzten IPA-Tag ein. Die Seite rechnet alle Fristen aus und zeigt oben, was als Nächstes dran ist. Im Reiter «Zeiterfassung» sammelst du deine Stunden für PkOrg.',sel:'#cockpit'},
    {h:'Drucken und sichern',t:'Unter «Sicherung und Druck» druckst du den Stand einer IPA: nur Termine, Zeit und die Checklisten deiner Rolle, wahlweise nur offene Punkte. Hier speicherst du auch regelmässig eine Sicherung, denn die Häkchen liegen nur in diesem Browser.',sel:'#settings',open:'settings'},
    {h:'IPA abschliessen',t:'Ist die Abrechnung eingereicht, schliesst du die IPA in Schritt 7 ab: Abschlussstand drucken, Sicherung speichern, abschliessen. Nach 90 Tagen erinnert dich die Seite, die lokalen Daten zu löschen.',sel:'#closeBox'}
  ];
  var tourI=0, tourLastTarget=null;
  /**
   * Zeigt einen Schritt der Einführung und hebt den zugehörigen Bereich hervor (nur auf dem Desktop).
   */
  function tourShow(){
    var s=TOUR[tourI]; $('tourStep').textContent='Schritt '+(tourI+1)+' von '+TOUR.length; $('tourH').textContent=s.h; $('tourText').textContent=s.t;
    $('tourDots').innerHTML=TOUR.map(function(_,i){return '<i class="'+(i===tourI?'on':'')+'"></i>';}).join('');
    $('tourPrev').hidden=tourI===0; $('tourNext').textContent=tourI===TOUR.length-1?'Los geht’s':'Weiter';
    if(tourLastTarget){ tourLastTarget.classList.remove('tour-target'); tourLastTarget=null; }
    document.body.classList.remove('tour-on');
    if(s.open&&$(s.open)) $(s.open).open=true;
    if(s.sel&&!mq.matches){ var el=document.querySelector(s.sel); var tgt=s.sel==='#addProfile'?el.closest('.ipa-box'):el;
      if(tgt){ tgt.classList.add('tour-target'); tourLastTarget=tgt; document.body.classList.add('tour-on'); tgt.scrollIntoView({block:'center'}); } }
    $('tourNext').focus();
  }
  /** Beendet die Einführung, merkt sich das und springt zum Anfang. */
  function tourEnd(){ $('tour').hidden=true; document.body.classList.remove('tour-on'); if(tourLastTarget){ tourLastTarget.classList.remove('tour-target'); tourLastTarget=null; }
    try{ localStorage.setItem(TOURKEY,'gesehen'); }catch(e){} window.scrollTo(0,0); }
  /** Startet die Einführung bei Schritt 1. */
  function tourStart(){ tourI=0; $('tour').hidden=false; tourShow(); }
  $('tourNext').addEventListener('click',function(){ if(tourI<TOUR.length-1){ tourI++; tourShow(); } else tourEnd(); });
  $('tourPrev').addEventListener('click',function(){ if(tourI>0){ tourI--; tourShow(); } });
  $('tourSkip').addEventListener('click',tourEnd);
  document.querySelectorAll('[data-open-tour]').forEach(function(b){ b.addEventListener('click',function(){ if(mq.matches) setMenu(false); tourStart(); }); });
  document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&!$('tour').hidden) tourEnd(); });
  // Mit «?ohne-einfuehrung» in der Adresse startet die Einführung nicht automatisch (z. B. für Tests oder Links an Erfahrene)
  (function(){ if(/ohne-einfuehrung/.test(location.search)) return; var seen=true; try{ seen=localStorage.getItem(TOURKEY)==='gesehen'; }catch(e){} if(!seen&&canStore) setTimeout(tourStart,300); })();

  // ---------- Darstellung: Automatisch, Hell, Dunkel ----------
  var THEMEKEY='ipa-leitfaden-darstellung';
  var sysDark=window.matchMedia('(prefers-color-scheme: dark)');
  /**
   * Ist die Seite gerade dunkel (fest gewählt oder nach Gerät)?
   * @returns {boolean}
   */
  function isDarkNow(){ var a=document.documentElement.getAttribute('data-theme'); return a==='dark'||(a!=='light'&&sysDark.matches); }
  /** Passt Symbol und Beschriftung des Hell/Dunkel-Knopfs an. */
  function syncThemeBtn(){ var d=isDarkNow(); document.documentElement.classList.toggle('is-dark',d);
    document.querySelectorAll('[data-theme-toggle]').forEach(function(b){ var l=d?'Zur hellen Darstellung wechseln':'Zur dunklen Darstellung wechseln'; b.setAttribute('aria-label',l); b.title=l; }); }
  /**
   * Setzt die Darstellung.
   * @param {"auto"|"hell"|"dunkel"} v
   */
  function applyTheme(v){ var r=document.documentElement; if(v==='hell') r.setAttribute('data-theme','light'); else if(v==='dunkel') r.setAttribute('data-theme','dark'); else r.removeAttribute('data-theme');
    syncThemeBtn(); }
  if(sysDark.addEventListener) sysDark.addEventListener('change',syncThemeBtn);
  // Umschalten; entspricht das Ergebnis der Geräteeinstellung, folgt die Seite wieder automatisch dem Gerät
  document.querySelectorAll('[data-theme-toggle]').forEach(function(b){ b.addEventListener('click',function(){ var wantDark=!isDarkNow(), v=(wantDark===sysDark.matches)?'auto':(wantDark?'dunkel':'hell'); applyTheme(v); try{ localStorage.setItem(THEMEKEY,v); }catch(e){} }); });
  var themeNow='auto'; try{ themeNow=localStorage.getItem(THEMEKEY)||'auto'; }catch(e){}
  applyTheme(themeNow);

  // ---------- Karte «Meine IPA»: Reiter ----------
  var TABS=['uebersicht','termine','zeit'], TABKEY='ipa-leitfaden-reiter', curTab='termine';
  /**
   * Zeigt einen Reiter der Karte «Meine IPA» und merkt ihn sich.
   * @param {"uebersicht"|"termine"|"zeit"} id
   * @param {boolean} [focus] Fokus auf den Reiter setzen (Tastaturbedienung)
   */
  function setTab(id,focus){
    if(TABS.indexOf(id)<0||$('tab-'+id).hidden) id='termine'; curTab=id;
    TABS.forEach(function(k){ var on=k===id, b=$('tab-'+k); $(k).hidden=!on; b.setAttribute('aria-selected',on?'true':'false'); b.tabIndex=on?0:-1; b.classList.toggle('on',on); });
    try{ localStorage.setItem(TABKEY,id); }catch(e){}
    if(typeof markScrollable==='function') setTimeout(markScrollable,0);
    if(focus) $('tab-'+id).focus();
  }
  TABS.forEach(function(k,i){ var b=$('tab-'+k);
    b.addEventListener('click',function(){ setTab(k); });
    b.addEventListener('keydown',function(e){ if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft') return; e.preventDefault();
      var vis=TABS.filter(function(x){return !$('tab-'+x).hidden;}), j=vis.indexOf(curTab); j=(j+(e.key==='ArrowRight'?1:vis.length-1))%vis.length; setTab(vis[j],true); }); });
  /**
   * Öffnet einen Reiter und scrollt zur Karte; schliesst auf dem Handy das Menü.
   * @param {string} k
   */
  function goTab(k){ setTab(k); var c=$('cockpit'); c.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}); if(mq.matches) setMenu(false); }
  document.querySelectorAll('nav a[data-nav]').forEach(function(a){ if(TABS.indexOf(a.dataset.nav)<0) return;
    a.addEventListener('click',function(e){ e.preventDefault(); if(history.replaceState) history.replaceState(null,'','#'+a.dataset.nav); goTab(a.dataset.nav); }); });
  window.addEventListener('hashchange',function(){ var h=location.hash.slice(1); if(TABS.indexOf(h)>-1) goTab(h); });
  (function(){ var h=location.hash.slice(1), s=null; try{ s=localStorage.getItem(TABKEY); }catch(e){} setTab(TABS.indexOf(h)>-1?h:(s||'termine')); })();
  /**
   * Aktualisiert die IPA-Leiste (Beruf, Rolle) und ob die Karte gedruckt wird (nur mit Terminen oder Zeiten).
   */
  function cockpitState(){ $('cockpit').classList.toggle('has-data',$('termine').classList.contains('has-dates')||$('zeit').classList.contains('has-times')); 
    var r=myRoles(); $('ipaBarMeta').textContent=berufKurz()+(r.length?' · '+rolesText():'')+(isClosed(state.active)?' · abgeschlossen':''); }
  if(window.MutationObserver){ var mo=new MutationObserver(cockpitState); ['termine','zeit'].forEach(function(id){ mo.observe($(id),{attributes:true,attributeFilter:['class']}); }); }
  sel.addEventListener('change',cockpitState); cockpitState();

  // ---------- Verweise auf die Beispiele ----------
  [['schritt-5-dokumentation-lesen-und-vorbereiten','für Begründungen der Bewertung'],['schritt-6-praesentation-bewertung-feedback','für Fragen im Fachgespräch']].forEach(function(x){
    var sec=document.getElementById(x[0]); if(!sec||!document.getElementById('beispiele-schwach-und-gut')) return; var p=document.createElement('p'); p.className='see-also';
    p.innerHTML='Siehe auch: <a href="#beispiele-schwach-und-gut">Beispiele «schwach und gut»</a> '+x[1]+'.';
    var anchor=sec.querySelector('.sec-when')||sec.querySelector('.sec-tools'); anchor.parentNode.insertBefore(p,anchor.nextSibling); });

  // ---------- Textvorlagen (Daten der IPA werden eingesetzt; nichts wird gespeichert) ----------
  /**
   * Daten und Regeln der aktiven IPA für die Textvorlagen.
   * @returns {Object} {inf,edb,beruf,R,d2,d57,en,zeit,pr}
   */
  function tplDates(){ var P=computePlan(meta()), m=meta();
    var b0=myBeruf(), base={inf:b0.indexOf('inf-')===0, edb:b0==='edb', med:b0==='mm', beruf:BERUFE[b0].name, R:rulesFor(b0)};
    if(P.err) return Object.assign(base,{d2:'',d57:'',en:'',zeit:'',pr:''});
    return Object.assign(base,{d2:f(P.d2), d57:P.d5?(f(P.d5)+(P.d7&&P.d7<=P.en?' bis '+f(P.d7):'')):'', en:f(P.en), zeit:m.half==='half'?'13:00':'18:00', pr:P.pr?f(P.pr):''}); }
  var TPLS=[
    {sid:'schritt-2-kontakt-und-termine', title:'Textvorlage: Vorstellung beim Betrieb und Terminvorschläge', build:function(d){ return 'Guten Tag\n\n'+
      'Ich bin für die IPA von [Vorname Name der Kandidatin bzw. des Kandidaten] als [Hauptexpertin/Hauptexperte] eingeteilt und ab jetzt Ihre Ansprechperson. Sie erreichen mich unter [Telefon] und [E-Mail]. Für alles, was die IPA betrifft, nutzen wir bitte die History in PkOrg.\n\n'+
      (d.edb?'Gemäss IPA-Handbuch EDB koordiniert die Kandidatin bzw. der Kandidat die Besuchstermine. Bitte melden Sie sich mit Vorschlägen bei mir:\n'+
      '- Erstbesuch innert 8 bis 24 Stunden nach Start'+(d.d2?' (spätestens '+d.d2+')':'')+', online oder vor Ort: [Datum, Zeit, Ort]\n'+
      '- Zwischenbesuch zwischen dem 6. und 9. IPA-Tag'+(d.d57?' ('+d.d57+')':'')+', online nach Absprache: [Datum, Zeit]\n\n'
      :'Für die Besuche schlage ich folgende Termine vor:\n'+
      '- Erstbesuch (spätestens am '+d.R.erst+'. IPA-Tag'+(d.d2?', '+d.d2:'')+'): [Datum, Zeit, Ort]\n'+
      '- Zweitbesuch, online (5. bis 7. IPA-Tag'+(d.d57?', '+d.d57:'')+'): [Datum, Zeit]\n\n'+
      'Bitte bestätigen Sie mir die Termine oder schlagen Sie Alternativen vor.\n\n')+'Freundliche Grüsse\n[Name]'; }},
    {sid:'schritt-4-zweitbesuch', title:'Textvorlage: Erinnerung an die Abgabe', build:function(d){ return 'Guten Tag [Name]\n\n'+
      'Ich erinnere Sie an die Abgabe Ihrer IPA:\n'+
      '- Abgabe: '+(d.en?d.en+', bis '+d.zeit+' Uhr':'[Datum], bis [13:00 bzw. 18:00] Uhr')+', ohne Toleranz. Massgebend ist der Zeitpunkt des Signierens in PkOrg.\n'+
      (d.edb?'- Alle Dateien als komprimiertes Archiv hochladen (.zip, .tar.gz, .tar.bz2 oder .7z); vorher einen Test-Upload machen, «IPA definitiv einreichen» erst beim letzten Upload.\n'+
      '- KI-Tools: Quelle und Prompt im Anhang; Fremdhilfen im Arbeitsjournal deklarieren.\n'+
      '- Eine Verspätung kostet mindestens eine halbe Note.\n\n'
      :'- Ein PDF mit Teil 1 und Teil 2; im Anhang Besuchsprotokolle und Code (nicht nur als ZIP).\n'+
      '- Alle Hilfen inklusive KI im Arbeitsjournal mit Grund, Quelle und Datum deklarieren.\n\n')+
      'Viel Erfolg auf der Zielgeraden.\n\nFreundliche Grüsse\n[Name]'; }},
    {sid:'schritt-6-praesentation-bewertung-feedback', title:'Textvorlage: Ablauf des Präsentationstermins', build:function(d){ return 'Guten Tag\n\n'+
      'Gerne bestätige ich den Präsentationstermin vom '+(d.pr||'[Datum]')+' um [Zeit] in [Ort bzw. online].\n\n'+
      'Ablauf, höchstens 60 Minuten:\n'+
      (d.inf?'- Präsentation 15 bis 20 Minuten, auf Hochdeutsch, ohne Fragen\n'+
      '- Demo 5 bis 10 Minuten am Produkt im Zustand der Abgabe\n'+
      '- Fachgespräch zu mehreren Themen der Arbeit\n\n'
      :d.edb?'- Präsentation 15 bis 20 Minuten, in Mundart oder Schriftsprache, ohne Fragen; die Ergebnisse in der abgegebenen Version zeigen\n'+
      '- Fachgespräch zu vier Themenkomplexen, 30 bis 40 Minuten, in Mundart\n'+
      '- Dabei sind das Expertenteam und die vorgesetzte Fachkraft; weitere Gäste nur mit Bewilligung der Chefexpertin bzw. des Chefexperten\n\n'
      :'- [Ablauf und Dauer gemäss Vorgaben für '+d.beruf+' ergänzen]\n\n')+
      'Bitte sorgen Sie für einen ruhigen Raum und die nötige Technik (Beamer bzw. Bildschirmfreigabe).\n\nFreundliche Grüsse\n[Name]'; }}
  ];
  var MAIL='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';
  // Mediamatik: eigene Texte in der Du-Form (im Handbuch sind alle Beteiligten per Du)
  var MED_TPL=[
    function(d){ return 'Hallo [Vorname der VF]\n\n'+
      'Ich bin bei der IPA von [Vorname Name der Kandidatin bzw. des Kandidaten] als [Hauptexpertin/Hauptexperte] eingeteilt und ab jetzt deine Ansprechperson. Du erreichst mich unter [Telefon] und [E-Mail]; für alles zur IPA nutzen wir die History in PkOrg.\n\n'+
      'Der Erstbesuch findet in den ersten drei IPA-Tagen statt'+(d.d2?' (spätestens '+d.d2+')':'')+', dauert höchstens eine Stunde und ist online, ausser ihr wünscht ausdrücklich einen Besuch vor Ort. Mein Vorschlag: [Datum, Zeit]. Den Termin legen wir vor dem IPA-Start fest.\n\n'+
      'Spätestens beim Erstbesuch fixieren wir auch Präsentation und Fachgespräch: 1 bis 3 Wochen nach der Abgabe, vor Ort bei euch im Betrieb, spätestens am 10. Juni.\n\nLiebe Grüsse\n[Name]'; },
    function(d){ return 'Hallo [Vorname]\n\nEine kurze Erinnerung zur Abgabe deiner IPA:\n'+
      '- Abgabe: '+(d.en?d.en+', bis '+d.zeit+' Uhr':'[Datum], bis [13:00 bzw. 18:00] Uhr')+'. Es gilt der Zeitstempel am Ende des Uploads, ohne Toleranz.\n'+
      '- Lade etwa 4 Stunden vorher einen Test hoch und signiere am Schluss die Version, die gelten soll.\n'+
      '- Dokumentation als ein PDF (unter 100 Seiten), dazu alle Produkte; Dateien über 50 MB per Link (z. B. swisstransfer.com), der Link muss bei der Abgabe funktionieren.\n'+
      '- KI-Tools als Quelle angeben und wichtige Zwischenschritte in den Anhang legen.\n\nViel Erfolg auf der Zielgeraden!\n\nLiebe Grüsse\n[Name]'; },
    function(d){ return 'Hallo zusammen\n\nGerne bestätige ich den Termin für Präsentation und Fachgespräch am '+(d.pr||'[Datum]')+' um [Zeit] bei euch im Betrieb.\n\n'+
      'Ablauf, höchstens 60 Minuten:\n- Präsentation 15 bis 20 Minuten, in Mundart oder Hochdeutsch, ohne Unterbruch\n'+
      '- direkt danach das Fachgespräch zu vier Themenkomplexen, rund 40 Minuten, in Mundart\n'+
      '- Ausser dem Expertenteam, der VF und dir sind keine weiteren Personen dabei.\n\n'+
      'Bitte sorgt für einen ruhigen Raum und die nötige Technik.\n\nLiebe Grüsse\n[Name]'; }
  ];
  TPLS.forEach(function(tp,i){ var orig=tp.build; tp.build=function(d){ return (d.med&&MED_TPL[i])?MED_TPL[i](d):orig(d); }; });
  TPLS.forEach(function(tp,i){ var sec=document.getElementById(tp.sid); if(!sec||!FEATURES.vorlagen) return;
    var d=document.createElement('details'); d.className='tpl'; d.id='tpl'+i;
    d.innerHTML='<summary>'+MAIL+'<span></span></summary><div class="tpl-body"><textarea rows="12" aria-label="Textvorlage"></textarea>'+
      '<div class="fb-actions"><button type="button" class="btn">Text kopieren</button><button type="button" class="btn secondary" hidden>Neu erzeugen</button><span class="fb-msg" role="status"></span></div>'+
      '<p class="hint">Platzhalter in [eckigen Klammern] ersetzen. Der Text wird nicht gespeichert, Namen bleiben so ausserhalb der Seite.</p></div>';
    d.querySelector('summary span').textContent=tp.title;
    var ta=d.querySelector('textarea'), bs=d.querySelectorAll('.fb-actions button'), msg=d.querySelector('.fb-msg');
    tp.el=ta; tp.dirty=false; tp.regen=bs[1];
    ta.addEventListener('input',function(){ tp.dirty=true; bs[1].hidden=false; });
    bs[0].addEventListener('click',function(){ copyText(ta.value,msg); });
    bs[1].addEventListener('click',function(){ tp.dirty=false; bs[1].hidden=true; ta.value=tp.build(tplDates()); });
    var anchor=sec.querySelector('.see-also')||sec.querySelector('.sec-when')||sec.querySelector('.sec-tools'); anchor.parentNode.insertBefore(d,anchor.nextSibling); });
  /** Aktualisiert alle Textvorlagen, ausser von Hand bearbeitete. */
  function renderTemplates(){ var dd=tplDates(); TPLS.forEach(function(tp){ if(tp.el&&!tp.dirty) tp.el.value=tp.build(dd); }); }

  // ---------- Seitlich scrollbare Tabellen per Tastatur erreichbar machen ----------
  /** Macht seitlich scrollbare Tabellen per Tastatur erreichbar (tabindex, role="region"). */
  function markScrollable(){ document.querySelectorAll('.table-wrap').forEach(function(w){
    if(w.scrollWidth>w.clientWidth+1){ w.tabIndex=0; w.setAttribute('role','region'); w.setAttribute('aria-label','Tabelle, seitlich scrollbar'); }
    else { w.removeAttribute('tabindex'); w.removeAttribute('role'); w.removeAttribute('aria-label'); } }); }
  window.addEventListener('resize',function(){ clearTimeout(markScrollable.t); markScrollable.t=setTimeout(markScrollable,150); });
  setTimeout(markScrollable,0);

  // ---------- Beruf dieser IPA ----------
  var berufEdit=false, berufFor=null;
  /**
   * Zeigt Beruf und Berufsauswahl in der Karte, den Hinweis oben und die Hinweise bei berufsspezifischen Abschnitten.
   */
  function renderBeruf(){
    var b=myBeruf(), B=BERUFE[b], set=!!meta().beruf;
    if(typeof filterBerufe==='function') filterBerufe(b);
    // Spesen: bei EDB ÖV ohne Halbtax, keine Autospesen
    var tt=$('tTravel'); if(tt){ var km=tt.querySelector('option[value=km]'), oev=tt.querySelector('option[value=oev]');
      km.hidden=km.disabled=!!B.pauschal; oev.textContent=B.pauschal?'ÖV (2. Kl., ohne Halbtax)':'ÖV (Halbtax 2. Kl.)';
      if(B.pauschal&&tt.value==='km'){ tt.value=''; tt.dispatchEvent(new Event('change')); } }
    if(berufFor!==state.active){ berufEdit=false; berufFor=state.active; }
    $('berufName').textContent=B.name.replace('Informatiker:in EFZ ','Informatiker:in EFZ · ');
    $('berufCurrent').hidden=!set; $('berufPick').hidden=set&&!berufEdit;
    $('berufQ').textContent=set?'Beruf dieser IPA ändern:':'Für welchen Beruf ist diese IPA?';
    document.querySelectorAll('.bp').forEach(function(btn){ btn.setAttribute('aria-pressed',(set&&btn.dataset.beruf===b)?'true':'false'); });
    var note=$('berufNote');
    if(note){ var show=set&&(!B.inhalte||!!B.note); note.hidden=!show; note.innerHTML=''; if(show&&B.note){ var st0=document.createElement('strong'); st0.textContent='Beruf dieser IPA: '+B.name+'. ';
      note.appendChild(st0); note.appendChild(document.createTextNode(B.note+' ')); var a0=document.createElement('a'); a0.href='#'+B.ref; a0.textContent=B.refLink; note.appendChild(a0); } else if(show){ var st=document.createElement('strong'); st.textContent='Beruf dieser IPA: '+B.name+'. ';
      note.appendChild(st); note.appendChild(document.createTextNode('Die berufsspezifischen Inhalte (Kriterienkatalog, Handlungskompetenzbereiche, Dauer, Richtzeiten) sind für diesen Beruf noch nicht erfasst. Gekennzeichnete Abschnitte gelten für Informatiker:in EFZ. Ablauf, Termine, Zeiterfassung und Abschluss kannst du normal nutzen; massgebend sind die Unterlagen in PkOrg.')); } }
    document.querySelectorAll('section[data-beruf],section[data-beruf-teil]').forEach(function(sec){
      var own=sec.getAttribute('data-beruf')||sec.getAttribute('data-beruf-teil'), full=sec.hasAttribute('data-beruf');
      var h=sec.querySelector('.beruf-hint');
      if(!h){ h=document.createElement('p'); h.className='beruf-hint'; var body=sec.querySelector(':scope > .sec-body')||sec;
        var anchor=body.querySelector(':scope > .tpl')||body.querySelector(':scope > .see-also')||body.querySelector(':scope > .sec-when')||body.querySelector(':scope > .role-note')||body.querySelector(':scope > .sec-tools');
        if(anchor) anchor.parentNode.insertBefore(h,anchor.nextSibling); else { var h2=body.querySelector(':scope > h2'); if(h2) h2.parentNode.insertBefore(h,h2.nextSibling); else body.insertBefore(h,body.firstChild); } }
      h.hidden=own.split(' ').indexOf(b)>-1;
      var fehlt=!B.inhalte;
      h.textContent=full?('Dieser Abschnitt gilt für '+berufLabel(own)+'.'+(fehlt?' Die Inhalte für '+B.name+' folgen;':'')+' Die Punkte hier zählen für diese IPA nicht.')
                         :('Einzelne Angaben hier (z. B. Fristen, Dauer, Kriterien, Richtzeiten) gelten für '+berufLabel(own)+'. '+(B.ref?'Für '+B.name+' gelten eigene Vorgaben: ':'Für '+B.name+' bitte die Vorgaben in PkOrg prüfen.'));
      if(B.ref&&!full&&own.split(' ').indexOf(b)<0){ var lk=document.createElement('a'); lk.href='#'+B.ref; lk.textContent=B.refTitle; h.appendChild(lk); h.appendChild(document.createTextNode('.')); }
    });
  }
  document.querySelectorAll('.bp').forEach(function(btn){ btn.addEventListener('click',function(){
    meta().beruf=btn.dataset.beruf; berufEdit=false; save(); applyRoles(); renderPlan(); $('berufChange').focus(); }); });
  // Nur Inhalte des eigenen Berufs zeigen (Abschnitte, Navigation, Suche, Druck); «Alle Berufe anzeigen» hebt das auf
  /**
   * Blendet Abschnitte und Navigationseinträge anderer Berufe aus; leere Navigationsgruppen verschwinden ganz.
   * @param {string} b Beruf der aktiven IPA
   */
  function filterBerufe(b){
    var all=showAll;
    document.documentElement.classList.toggle('alle-berufe',all);
    document.querySelectorAll('main section[data-beruf]').forEach(function(sec){
      var off=!all&&sec.getAttribute('data-beruf').split(' ').indexOf(b)<0;
      sec.classList.toggle('beruf-off',off);
      var a=document.querySelector('nav a[data-nav="'+sec.id+'"]'); if(a) a.parentNode.classList.toggle('beruf-off',off);
    });
    // einzelne Absätze, Aufzählungspunkte und Tabellenzeilen («Informatik:» bzw. «EDB:» im Word)
    document.querySelectorAll('main p[data-beruf], main tr[data-beruf], main li[data-beruf]:not([data-roles])').forEach(function(e){
      e.classList.toggle('beruf-off',!all&&e.getAttribute('data-beruf').split(' ').indexOf(b)<0); });
    // Schrittnamen je Beruf (z. B. EDB: Zwischenbesuch statt Zweitbesuch)
    document.querySelectorAll('main section.step').forEach(function(sec){
      var t=sec.querySelector('h2 .sec-title'), n=document.querySelector('nav a[data-nav="'+sec.id+'"] .nav-label'); if(!t) return;
      if(!t.dataset.orig){ t.dataset.orig=t.textContent; if(n) n.dataset.orig=n.innerHTML; }
      var alt=!all&&BERUFE[b].titles&&BERUFE[b].titles[sec.id];
      t.textContent=alt?t.dataset.orig.replace(/:.*/,': '+alt):t.dataset.orig;
      if(n) n.innerHTML=alt?n.dataset.orig.replace(/<\/span>.*$/,'</span>'+alt):n.dataset.orig;
    });
    document.querySelectorAll('nav .nav-group').forEach(function(g){ var ol=g.nextElementSibling; if(!ol||ol.tagName!=='OL') return;
      var empty=![].some.call(ol.children,function(li){ return !li.classList.contains('beruf-off')&&!li.hidden; }); g.classList.toggle('beruf-off',empty); ol.classList.toggle('beruf-off',empty); });
  }
  $('berufChange').addEventListener('click',function(){ berufEdit=!berufEdit; renderBeruf(); if(berufEdit) document.querySelector('.bp[aria-pressed=true]')&&document.querySelector('.bp[aria-pressed=true]').focus(); });

  // ---------- IPA-Leiste: Position unter der Kopfzeile, Schnellknöpfe ----------
  /**
   * Misst Kopfzeile und IPA-Leiste und setzt --hdr und --bar-h (Position der Leiste und Abstand der Sprungziele).
   */
  function setHdr(){ var hh=mq.matches?document.querySelector('.side-head').getBoundingClientRect().height+20:0;
    document.documentElement.style.setProperty('--hdr',hh+'px');
    var bar=document.getElementById('ipaBar'); document.documentElement.style.setProperty('--bar-h',(hh+(bar?bar.getBoundingClientRect().height:0))+'px'); }
  // Schnellknöpfe in der IPA-Leiste: Reiter öffnen und ins erste Feld springen
  document.querySelectorAll('[data-goto-tab]').forEach(function(b){ b.addEventListener('click',function(){
    var k=b.getAttribute('data-goto-tab'); goTab(k); var f=k==='zeit'?$('tH'):$('pStart'); setTimeout(function(){ if(f) f.focus({preventScroll:true}); },350); }); });
  window.addEventListener('resize',setHdr); setHdr();

  // ---------- Kalenderdatei ----------
  /**
   * Datum im Kalenderformat JJJJMMTT.
   * @param {Date} d
   * @returns {string}
   */
  function icsDate(d){ return d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0'); }
  /**
   * Maskiert Text nach RFC 5545 (Backslash, Komma, Strichpunkt, Zeilenumbruch).
   * @param {string} s
   * @returns {string}
   */
  function icsText(s){ return String(s).replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\n/g,'\\n'); }
  /**
   * Formatierte Beschreibung (X-ALT-DESC) in Segoe UI. Kommas und Strichpunkte als HTML-Zeichen, damit keine Maskierung nötig ist; Outlook zeigt sonst Times New Roman.
   * @param {string} desc
   * @param {boolean} calc berechneter Termin (dann Hinweis auf Feiertage)
   * @returns {string}
   */
  function icsHtml(desc,calc){
    // erst ; dann , ersetzen (sonst würde das ; von &#44; nochmals ersetzt)
    var h=function(s){ return esc(s).replace(/;/g,'&#59;').replace(/,/g,'&#44;'); };
    return '<!DOCTYPE HTML><html><body><div style="font-family:Segoe UI"><div style="font-size:11pt"><p>'+h(desc)+'</p>'+
      (calc?'<p><small>'+h('Berechnet mit dem IPA-Leitfaden. Feiertage und Ferien sind nicht berücksichtigt.')+'</small></p>':'')+'</div></div></body></html>';
  }
  $('icsBtn').addEventListener('click',function(){
    var ev=window.__planEvents||[]; if(!ev.length) return;
    var stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z'), name=currentName();
    var L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//IPA-Leitfaden//DE','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
    ev.forEach(function(e,i){
      L.push('BEGIN:VEVENT','UID:ipa-'+icsDate(e.from)+'-'+i+'-'+Math.random().toString(36).slice(2,8)+'@ipa-leitfaden','DTSTAMP:'+stamp,
        'DTSTART;VALUE=DATE:'+icsDate(e.from),'DTEND;VALUE=DATE:'+icsDate(addDays(e.to||e.from,1)),
        'SUMMARY:'+icsText(name+': '+e.title),
        'DESCRIPTION:'+icsText(e.desc+'.'+(e.calc?'\n\nBerechnet mit dem IPA-Leitfaden. Feiertage und Ferien sind nicht berücksichtigt.':'')),
        // Formatierte Fassung: Outlook zeigt sonst reinen Text in einer Serifenschrift.
        // Ohne Kommas und Strichpunkte (als HTML-Zeichen kodiert), damit keine Maskierung nötig ist.
        'X-ALT-DESC;FMTTYPE=text/html:'+icsHtml(e.desc+'.',e.calc),
        'TRANSP:TRANSPARENT');
      if(e.alarm){ L.push('BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+icsText(name+': '+e.title),'TRIGGER:-P'+e.alarm+'D','END:VALARM'); }
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    /**
     * Faltet eine Kalenderzeile nach 75 Byte (RFC 5545), ohne UTF-8-Zeichen zu zerschneiden.
     * @param {string} l
     * @returns {string}
     */
    function fold(l){ var out=[],cur='',bytes=0; for(var ch of l){ var n=new TextEncoder().encode(ch).length; if(bytes+n>73){ out.push(cur); cur=' '; bytes=1; } cur+=ch; bytes+=n; } out.push(cur); return out.join('\r\n'); }
    saveFile('IPA-Termine-'+(name.replace(/[^A-Za-z0-9_-]+/g,'-').replace(/^-|-$/g,'')||'IPA')+'.ics',L.map(fold).join('\r\n')+'\r\n','text/calendar');
  });

  // Bei Profilwechsel oder Häkchen Termine/Banner aktualisieren
  sel.addEventListener('change',loadPlanner);
  boxes.forEach(function(b){ b.addEventListener('change',renderPlan); });
  document.getElementById('addProfile').addEventListener('click',loadPlanner);
  document.getElementById('deleteProfile').addEventListener('click',loadPlanner);
  document.querySelectorAll('[data-reset]').forEach(function(btn){ btn.addEventListener('click',renderPlan); });
  document.getElementById('renameProfile').addEventListener('click',renderPlan);

  // Nach einer löschenden Aktion klappt «Weitere Aktionen» wieder zu
  ['resetAll','deleteProfile'].forEach(function(id){ document.getElementById(id).addEventListener('click',function(){ setTimeout(function(){ document.getElementById('moreActions').open=false; },0); }); });
  renderProfiles(); applyChecks(); loadPlanner(); renderBackup();
})();
