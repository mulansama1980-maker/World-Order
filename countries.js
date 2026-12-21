'use strict';
/* WORLD ORDER — static geopolitical data. Dynamic values are copied into the game state at start. */

// Flag specs: d = stripe direction (h/v), s = stripe colours, w = stripe weights, o = overlay shapes on a 30x20 canvas.
// Shapes: ['c',x,y,r,fill] circle, ['r',x,y,w,h,fill] rectangle, ['p','x,y x,y ...',fill] polygon, ['l',x1,y1,x2,y2,stroke,width] line.
const UKX = [['l',0,0,30,20,'#fff',4],['l',30,0,0,20,'#fff',4],['l',0,0,30,20,'#c8102e',1.4],['l',30,0,0,20,'#c8102e',1.4],['r',12,0,6,20,'#fff'],['r',0,7,30,6,'#fff'],['r',13,0,4,20,'#c8102e'],['r',0,8,30,4,'#c8102e']];
const COUNTRY_DATA = [
 {id:'USA',name:'United States',cap:'Washington, D.C.',pop:335,gdp:27000,gov:'Federal presidential republic',eco:92,mil:96,stab:62,dip:96,res:78,pers:'opportunistic',ideo:10,lon:-98,lat:39,exp:1,milPct:3.4,tax:27,debt:120,pot:2.0,infl:3.2,unemp:4.0,tb:-3,dem:1,nuke:1,reg:'North America',
  f:{d:'h',s:['#b22234','#fff','#b22234','#fff','#b22234','#fff','#b22234'],o:[['r',0,0,13,10.8,'#3c3b6e']]}},
 {id:'CAN',name:'Canada',cap:'Ottawa',pop:40,gdp:2140,gov:'Federal parliamentary democracy',eco:68,mil:42,stab:78,dip:62,res:86,pers:'diplomatic',ideo:-10,lon:-100,lat:56,exp:1,milPct:1.3,tax:33,debt:107,pot:1.8,infl:2.9,unemp:5.5,tb:0,dem:1,nuke:0,reg:'North America',
  f:{d:'v',s:['#d52b1e','#fff','#d52b1e'],w:[1,2,1],o:[['c',15,10,3.4,'#d52b1e']]}},
 {id:'GBR',name:'United Kingdom',cap:'London',pop:68,gdp:3340,gov:'Parliamentary monarchy',eco:74,mil:72,stab:66,dip:82,res:48,pers:'diplomatic',ideo:15,lon:-2,lat:54,exp:0,milPct:2.3,tax:33,debt:100,pot:1.4,infl:3.0,unemp:4.2,tb:-3,dem:1,nuke:1,reg:'Europe',
  f:{d:'h',s:['#012169'],o:UKX}},
 {id:'FRA',name:'France',cap:'Paris',pop:68,gdp:3030,gov:'Semi-presidential republic',eco:72,mil:74,stab:60,dip:82,res:42,pers:'defensive',ideo:0,lon:2,lat:47,exp:0,milPct:2.0,tax:40,debt:111,pot:1.3,infl:2.5,unemp:7.3,tb:-2,dem:1,nuke:1,reg:'Europe',
  f:{d:'v',s:['#0055a4','#fff','#ef4135']}},
 {id:'DEU',name:'Germany',cap:'Berlin',pop:84,gdp:4460,gov:'Federal parliamentary republic',eco:82,mil:58,stab:74,dip:80,res:30,pers:'economic',ideo:-5,lon:10,lat:51,exp:0,milPct:1.6,tax:38,debt:64,pot:1.0,infl:2.4,unemp:3.2,tb:5,dem:1,nuke:0,reg:'Europe',
  f:{d:'h',s:['#000','#dd0000','#ffce00']}},
 {id:'RUS',name:'Russia',cap:'Moscow',pop:144,gdp:2020,gov:'Authoritarian semi-presidential republic',eco:56,mil:82,stab:55,dip:68,res:92,pers:'expansionist',ideo:60,lon:90,lat:60,exp:1,milPct:4.5,tax:28,debt:20,pot:1.5,infl:6.0,unemp:3.0,tb:6,dem:0,nuke:1,reg:'Eurasia',
  f:{d:'h',s:['#fff','#0039a6','#d52b1e']}},
 {id:'CHN',name:'China',cap:'Beijing',pop:1410,gdp:17800,gov:'One-party socialist state',eco:90,mil:88,stab:70,dip:88,res:70,pers:'economic',ideo:40,lon:104,lat:35,exp:0,milPct:1.7,tax:26,debt:83,pot:4.5,infl:0.8,unemp:5.1,tb:3,dem:0,nuke:1,reg:'East Asia',
  f:{d:'h',s:['#de2910'],o:[['c',5,5.5,3,'#ffde00'],['c',10,2.5,.9,'#ffde00'],['c',12,5,.9,'#ffde00'],['c',12,8,.9,'#ffde00'],['c',10,10.5,.9,'#ffde00']]}},
 {id:'JPN',name:'Japan',cap:'Tokyo',pop:124,gdp:4210,gov:'Parliamentary constitutional monarchy',eco:80,mil:60,stab:78,dip:74,res:18,pers:'defensive',ideo:20,lon:138,lat:36,exp:0,milPct:1.2,tax:34,debt:255,pot:0.7,infl:2.8,unemp:2.6,tb:0,dem:1,nuke:0,reg:'East Asia',
  f:{d:'h',s:['#fff'],o:[['c',15,10,6,'#bc002d']]}},
 {id:'IND',name:'India',cap:'New Delhi',pop:1430,gdp:3550,gov:'Federal parliamentary republic',eco:66,mil:74,stab:62,dip:70,res:52,pers:'neutral',ideo:25,lon:78,lat:22,exp:0,milPct:2.4,tax:18,debt:82,pot:6.2,infl:5.0,unemp:7.0,tb:-2,dem:1,nuke:1,reg:'South Asia',
  f:{d:'h',s:['#ff9933','#fff','#138808'],o:[['c',15,10,2.4,'#000080']]}},
 {id:'BRA',name:'Brazil',cap:'Brasília',pop:216,gdp:2170,gov:'Federal presidential republic',eco:56,mil:44,stab:52,dip:56,res:86,pers:'neutral',ideo:-15,lon:-52,lat:-12,exp:1,milPct:1.1,tax:33,debt:85,pot:2.2,infl:4.4,unemp:7.8,tb:1,dem:1,nuke:0,reg:'South America',
  f:{d:'h',s:['#009c3b'],o:[['p','15,2 28,10 15,18 2,10','#ffdf00'],['c',15,10,4.5,'#002776']]}},
 {id:'ARG',name:'Argentina',cap:'Buenos Aires',pop:46,gdp:640,gov:'Federal presidential republic',eco:38,mil:28,stab:40,dip:36,res:66,pers:'isolationist',ideo:40,lon:-64,lat:-34,exp:0,milPct:0.7,tax:26,debt:85,pot:2.5,infl:14,unemp:7.0,tb:1,dem:1,nuke:0,reg:'South America',
  f:{d:'h',s:['#74acdf','#fff','#74acdf'],o:[['c',15,10,2.2,'#f6b40e']]}},
 {id:'AUS',name:'Australia',cap:'Canberra',pop:26,gdp:1720,gov:'Federal parliamentary monarchy',eco:60,mil:46,stab:80,dip:58,res:88,pers:'defensive',ideo:0,lon:134,lat:-25,exp:1,milPct:2.0,tax:30,debt:50,pot:2.0,infl:3.5,unemp:4.0,tb:1,dem:1,nuke:0,reg:'Oceania',
  f:{d:'h',s:['#00247d'],o:[['r',0,0,14,9,'#012169'],['r',6,0,2,9,'#fff'],['r',0,3.5,14,2,'#fff'],['r',6.4,0,1.2,9,'#c8102e'],['r',0,4,14,1.2,'#c8102e'],['c',7,15,1.7,'#fff'],['c',22,6,1,'#fff'],['c',24,13,1,'#fff'],['c',19,10,1,'#fff']]}},
 {id:'ZAF',name:'South Africa',cap:'Pretoria',pop:60,gdp:380,gov:'Parliamentary republic',eco:38,mil:34,stab:42,dip:48,res:78,pers:'diplomatic',ideo:-20,lon:24,lat:-29,exp:1,milPct:0.9,tax:27,debt:74,pot:1.5,infl:5.0,unemp:32,tb:1,dem:1,nuke:0,reg:'Africa',
  f:{d:'h',s:['#de3831','#fff','#007a4d','#fff','#002395'],w:[3,1,2,1,3],o:[['p','0,0 11,10 0,20','#000']]}},
 {id:'EGY',name:'Egypt',cap:'Cairo',pop:112,gdp:400,gov:'Presidential republic (dominant-party)',eco:36,mil:56,stab:45,dip:52,res:40,pers:'opportunistic',ideo:45,lon:30,lat:27,exp:1,milPct:1.8,tax:15,debt:90,pot:4.0,infl:25,unemp:7,tb:-3,dem:0,nuke:0,reg:'Middle East',
  f:{d:'h',s:['#ce1126','#fff','#000'],o:[['c',15,10,2,'#c09300']]}},
 {id:'TUR',name:'Turkey',cap:'Ankara',pop:85,gdp:1110,gov:'Presidential republic',eco:52,mil:66,stab:48,dip:60,res:34,pers:'opportunistic',ideo:40,lon:35,lat:39,exp:0,milPct:2.0,tax:24,debt:30,pot:3.5,infl:40,unemp:9,tb:-3,dem:1,nuke:0,reg:'Middle East',
  f:{d:'h',s:['#e30a17'],o:[['c',12,10,5,'#fff'],['c',13.6,10,4,'#e30a17'],['c',18.5,10,1.6,'#fff']]}},
 {id:'SAU',name:'Saudi Arabia',cap:'Riyadh',pop:36,gdp:1070,gov:'Absolute monarchy',eco:50,mil:60,stab:68,dip:66,res:95,pers:'economic',ideo:50,lon:45,lat:24,exp:1,milPct:6.5,tax:30,debt:26,pot:3.0,infl:2.0,unemp:5,tb:8,dem:0,nuke:0,reg:'Middle East',
  f:{d:'h',s:['#006c35'],o:[['r',7,7,16,2,'#fff'],['r',6,12.5,18,1.4,'#fff']]}},
 {id:'IRN',name:'Iran',cap:'Tehran',pop:89,gdp:400,gov:'Theocratic republic',eco:34,mil:62,stab:42,dip:40,res:90,pers:'aggressive',ideo:70,lon:53,lat:32,exp:1,milPct:3.5,tax:15,debt:35,pot:2.5,infl:30,unemp:9,tb:3,dem:0,nuke:0,reg:'Middle East',
  f:{d:'h',s:['#239f40','#fff','#da0000'],o:[['c',15,10,2,'#da0000']]}},
 {id:'KOR',name:'South Korea',cap:'Seoul',pop:52,gdp:1710,gov:'Presidential republic',eco:74,mil:70,stab:68,dip:60,res:12,pers:'defensive',ideo:10,lon:128,lat:36,exp:0,milPct:2.7,tax:28,debt:55,pot:2.2,infl:2.6,unemp:2.8,tb:3,dem:1,nuke:0,reg:'East Asia',
  f:{d:'h',s:['#fff'],o:[['c',15,10,4.6,'#0047a0'],['p','10.4,10 19.6,10 19.6,5.4 10.4,5.4','#cd2e3a']]}},
 {id:'MEX',name:'Mexico',cap:'Mexico City',pop:128,gdp:1790,gov:'Federal presidential republic',eco:56,mil:36,stab:45,dip:50,res:56,pers:'economic',ideo:-20,lon:-102,lat:23,exp:1,milPct:0.6,tax:18,debt:52,pot:2.6,infl:4.4,unemp:3.0,tb:0,dem:1,nuke:0,reg:'North America',
  f:{d:'v',s:['#006847','#fff','#ce1126'],o:[['c',15,10,2.4,'#8c6a2d']]}},
 {id:'IDN',name:'Indonesia',cap:'Jakarta',pop:277,gdp:1370,gov:'Presidential republic',eco:52,mil:46,stab:62,dip:52,res:84,pers:'neutral',ideo:10,lon:113,lat:-2,exp:1,milPct:0.8,tax:14,debt:39,pot:5.0,infl:2.8,unemp:5.3,tb:1,dem:1,nuke:0,reg:'Southeast Asia',
  f:{d:'h',s:['#e70011','#fff']}},
 {id:'PAK',name:'Pakistan',cap:'Islamabad',pop:240,gdp:375,gov:'Federal parliamentary republic',eco:28,mil:62,stab:34,dip:38,res:36,pers:'defensive',ideo:45,lon:70,lat:30,exp:0,milPct:3.0,tax:12,debt:75,pot:3.0,infl:22,unemp:8,tb:-3,dem:1,nuke:1,reg:'South Asia',
  f:{d:'h',s:['#01411c'],o:[['r',0,0,7.5,20,'#fff'],['c',19,10,5,'#fff'],['c',20.6,9,4.4,'#01411c']]}},
 {id:'NGA',name:'Nigeria',cap:'Abuja',pop:224,gdp:365,gov:'Federal presidential republic',eco:32,mil:36,stab:38,dip:42,res:80,pers:'diplomatic',ideo:10,lon:8,lat:9,exp:1,milPct:0.6,tax:10,debt:40,pot:3.2,infl:28,unemp:5,tb:1,dem:1,nuke:0,reg:'Africa',
  f:{d:'v',s:['#008751','#fff','#008751']}},
 {id:'POL',name:'Poland',cap:'Warsaw',pop:38,gdp:810,gov:'Parliamentary republic',eco:50,mil:56,stab:66,dip:44,res:32,pers:'defensive',ideo:30,lon:19,lat:52,exp:0,milPct:4.0,tax:33,debt:50,pot:3.0,infl:3.8,unemp:2.9,tb:0,dem:1,nuke:0,reg:'Europe',
  f:{d:'h',s:['#fff','#dc143c']}},
 {id:'ITA',name:'Italy',cap:'Rome',pop:59,gdp:2250,gov:'Parliamentary republic',eco:66,mil:58,stab:60,dip:66,res:22,pers:'diplomatic',ideo:25,lon:12,lat:42,exp:0,milPct:1.5,tax:42,debt:137,pot:0.9,infl:2.2,unemp:7.2,tb:1,dem:1,nuke:0,reg:'Europe',
  f:{d:'v',s:['#009246','#fff','#ce2b37']}}
];

// Starting blocs. Alliances are real objects in the simulation: members can leave, be invited, or abandon each other.
const START_ALLIANCES = [
 {name:'Atlantic Pact', members:['USA','CAN','GBR','FRA','DEU','TUR','POL','ITA']},
 {name:'Pacific Partnership', members:['USA','JPN','KOR','AUS']},
 {name:'Eurasian Concord', members:['RUS','CHN','IRN']},
 {name:'Gulf & Nile Pact', members:['SAU','EGY']}
];
const RIVALRIES = [['USA','CHN',-45],['USA','RUS',-60],['USA','IRN',-65],['CHN','JPN',-45],['CHN','IND',-45],['IND','PAK',-70],['RUS','POL',-65],['RUS','GBR',-50],['RUS','DEU',-35],['RUS','FRA',-25],['IRN','SAU',-50],['IRN','TUR',-20],['ARG','GBR',-25],['EGY','TUR',-20],['JPN','RUS',-30],['KOR','CHN',-20],['AUS','CHN',-30],['IRN','GBR',-45],['PAK','USA',-10],['TUR','FRA',-10]];
const FRIENDSHIPS = [['USA','MEX',15],['USA','SAU',25],['USA','EGY',20],['CHN','PAK',45],['RUS','IND',28],['RUS','CHN',20],['IND','USA',20],['IND','JPN',30],['IND','AUS',25],['BRA','ARG',25],['BRA','CHN',20],['ZAF','BRA',30],['ZAF','IND',30],['ZAF','CHN',20],['SAU','PAK',30],['TUR','PAK',30],['NGA','ZAF',25],['IDN','AUS',10],['IDN','CHN',15],['MEX','CAN',30],['KOR','JPN',10],['GBR','AUS',25],['FRA','DEU',20],['CHN','IRN',10],['TUR','SAU',10]];

// Fictionalised strategic regions that countries compete to influence.
const REGIONS = [
 {id:'meridian',name:'Meridian Strait',lon:108,lat:8,interested:['CHN','IDN','JPN','KOR','AUS','IND','USA'],desc:'A congested maritime chokepoint carrying much of Asia\u2019s trade.'},
 {id:'boreal',name:'Boreal Passage',lon:40,lat:72,interested:['RUS','CAN','USA','CHN','GBR'],desc:'Newly navigable Arctic routes and untapped energy reserves.'},
 {id:'cobalt',name:'Cobalt Basin',lon:24,lat:-4,interested:['CHN','FRA','NGA','ZAF','USA','IND'],desc:'A mineral-rich basin vital to batteries and electronics.'},
 {id:'levant',name:'Levant Gulf',lon:50,lat:26,interested:['SAU','IRN','TUR','EGY','USA','GBR','FRA'],desc:'Sea lanes and oil terminals that feed the global energy market.'}
];
const PERS = {
 expansionist:{war:.9,mil:.8,dip:.35,trade:.45,iso:.1,ally:.5,sanc:.6,caut:.2,desc:'Seeks regional influence and military power'},
 diplomatic:{war:.1,mil:.3,dip:.9,trade:.7,iso:0,ally:.8,sanc:.2,caut:.7,desc:'Prefers negotiation, alliances and cooperation'},
 isolationist:{war:.15,mil:.4,dip:.2,trade:.3,iso:.9,ally:.15,sanc:.2,caut:.8,desc:'Avoids unnecessary foreign entanglements'},
 economic:{war:.15,mil:.3,dip:.6,trade:.95,iso:.1,ally:.4,sanc:.3,caut:.7,desc:'Prioritises trade, industry and investment'},
 aggressive:{war:.8,mil:.9,dip:.25,trade:.35,iso:.1,ally:.4,sanc:.8,caut:.15,desc:'Quick to threaten rivals and enter conflicts'},
 defensive:{war:.1,mil:.8,dip:.5,trade:.5,iso:.3,ally:.7,sanc:.3,caut:.6,desc:'Prioritises security and deterrence'},
 opportunistic:{war:.45,mil:.5,dip:.6,trade:.7,iso:.1,ally:.55,sanc:.5,caut:.4,desc:'Exploits instability and shifting power balances'},
 neutral:{war:.08,mil:.35,dip:.5,trade:.6,iso:.5,ally:.2,sanc:.15,caut:.8,desc:'Avoids picking sides unless threatened'}
};
