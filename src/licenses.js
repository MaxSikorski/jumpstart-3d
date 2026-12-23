// Open-source credits: the libraries and fonts inside JumpStart 3D, their copyright holders and
// their licenses (shown in About). The full license texts are below.
export const CREDITS = [
 {"name": "TensorFlow.js", "ver": "4.22.0", "use": "Runs the pose model for motion capture (Chisel → Puppet Animator), on the graphics card or the processor. Loaded only when motion capture starts.", "copy": "Copyright 2018-2024 Google LLC", "lic": "Apache License 2.0", "text": "apache", "url": "https://github.com/tensorflow/tfjs"},
 {"name": "MoveNet SinglePose Lightning", "ver": "4", "use": "The pose model: finds 17 body points in each camera frame for motion capture.", "copy": "Copyright 2021 Google LLC", "lic": "Apache License 2.0", "text": "apache", "url": "https://tfhub.dev/google/movenet/singlepose/lightning/4"},
 {"name": "Human (browser build of TensorFlow.js) and Human Models (MoveNet in TensorFlow.js format)", "ver": "3.3.6 / 3.0.6", "use": "The packaged TensorFlow.js browser build and the MoveNet model in TensorFlow.js format used for motion capture.", "copy": "Copyright (c) 2021 Vladimir Mandic", "lic": "MIT", "text": "mit-human", "url": "https://github.com/vladmandic/human"},
 {
  "name": "three.js",
  "ver": "r169",
  "use": "All 3D drawing: the main view, Chisel, the Projector, FlexiGen and Mesh to STEP.",
  "copy": "Copyright © 2010-2024 three.js authors",
  "lic": "MIT",
  "text": "mit-three",
  "url": "https://github.com/mrdoob/three.js"
 },
 {
  "name": "replicad",
  "ver": "1.1.0",
  "use": "The CAD layer between the app and the geometry engine (sketches, extrude, fillets, STEP).",
  "copy": "Copyright 2023 QuaroTech Sàrl (Steve Genoud)",
  "lic": "MIT",
  "text": "mit-replicad",
  "url": "https://github.com/sgenoud/replicad"
 },
 {
  "name": "Open CASCADE Technology (OCCT), as replicad-opencascadejs",
  "ver": "1.2.1 (built with opencascade.js)",
  "use": "The geometry engine (the WebAssembly file the app loads at start).",
  "copy": "Copyright © Open CASCADE SAS; opencascade.js © Sebastian Alff; build configuration © Steve Genoud",
  "lic": "LGPL-2.1 (OCCT: LGPL-2.1 with the Open CASCADE Exception)",
  "text": "lgpl",
  "url": "https://github.com/Open-Cascade-SAS/OCCT",
  "src": "Source code: OCCT https://github.com/Open-Cascade-SAS/OCCT · opencascade.js https://github.com/donalffons/opencascade.js · this build's configuration https://github.com/sgenoud/replicad/tree/main/packages/replicad-opencascadejs. The engine is kept as its own file (occt-gz.wasm, or a separate block inside the single-file version), so it can be swapped for another build. The JumpStart 3D source download includes the engine files and how to rebuild the app with them."
 },
 {
  "name": "opentype.js",
  "ver": "1.3.4",
  "use": "Reads the fonts for the Text tool.",
  "copy": "Copyright © 2020 Frederik De Bleser",
  "lic": "MIT",
  "text": "mit-opentype",
  "url": "https://github.com/opentypejs/opentype.js"
 },
 {
  "name": "Flatbush",
  "ver": "4.6.2",
  "use": "A fast spatial index used inside replicad.",
  "copy": "Copyright © 2022 Vladimir Agafonkin",
  "lic": "ISC",
  "text": "isc",
  "url": "https://github.com/mourner/flatbush"
 },
 {
  "name": "Poppins Bold (font, subset)",
  "ver": "",
  "use": "The \"Rounded sans\" font of the Text tool.",
  "copy": "Copyright 2020 The Poppins Project Authors (https://github.com/itfoundry/Poppins)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/itfoundry/Poppins"
 },
 {
  "name": "Liberation Serif Bold and Liberation Mono Bold (fonts, subsets)",
  "ver": "",
  "use": "The \"Serif\" and \"Mono\" fonts of the Text tool. Shortened to the letters the tool needs and renamed JumpStart Serif / JumpStart Mono, since modified versions may not use the original names.",
  "copy": "Digitized data copyright © 2010 Google Corporation; Copyright © 2012 Red Hat, Inc.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/liberationfonts/liberation-fonts"
 },
 {
  "name": "Anton (font, subset)",
  "ver": "",
  "use": "The \"Bold condensed\" font of the Text tool (a subset, renamed JumpStart Bold condensed).",
  "copy": "Copyright 2020 The Anton Project Authors (https://github.com/googlefonts/AntonFont.git)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/anton"
 },
 {
  "name": "Bebas Neue (font, subset)",
  "ver": "",
  "use": "The \"Tall capitals\" font of the Text tool (a subset, renamed JumpStart Tall capitals).",
  "copy": "Copyright 2019 The Bebas Neue Project Authors (https://github.com/dharmatype/Bebas-Neue)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/bebasneue"
 },
 {
  "name": "Archivo Black (font, subset)",
  "ver": "",
  "use": "The \"Heavy sans\" font of the Text tool (a subset, renamed JumpStart Heavy sans).",
  "copy": "Copyright 2017 The Archivo Black Project Authors (https://github.com/Omnibus-Type/ArchivoBlack)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/archivoblack"
 },
 {
  "name": "Montserrat (font, subset)",
  "ver": "",
  "use": "The \"Modern sans\" font of the Text tool (a subset, renamed JumpStart Modern sans).",
  "copy": "Copyright 2011 The Montserrat Project Authors (https://github.com/JulietaUla/Montserrat)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/montserrat"
 },
 {
  "name": "Oswald (font, subset)",
  "ver": "",
  "use": "The \"Condensed sans\" font of the Text tool (a subset, renamed JumpStart Condensed sans).",
  "copy": "Copyright 2016 The Oswald Project Authors (https://github.com/googlefonts/OswaldFont)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/oswald"
 },
 {
  "name": "Lato (font, subset)",
  "ver": "",
  "use": "The \"Clean sans\" font of the Text tool, a subset renamed JumpStart Clean sans because \"Lato\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2011-2015 by tyPoland Lukasz Dziedzic (http://www.typoland.com/) with Reserved Font Name \"Lato\". Licensed under the SIL Open Font License, Version 1.1 (http://scripts.sil.org/OFL).",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/lato"
 },
 {
  "name": "Fredoka (font, subset)",
  "ver": "",
  "use": "The \"Rounded bubbly\" font of the Text tool (a subset, renamed JumpStart Rounded bubbly).",
  "copy": "Copyright 2016 The Fredoka Project Authors (https://github.com/hafontia/Fredoka-One)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/fredoka"
 },
 {
  "name": "Varela Round (font, subset)",
  "ver": "",
  "use": "The \"Rounded\" font of the Text tool, a subset renamed JumpStart Rounded because \"Varela Round\" is a Reserved Font Name.",
  "copy": "Copyright 2023 The Varela Round Project Authors (https://github.com/alefalefalef/Varela-Round-Hebrew/), with Reserved Font Names 'Varela' and 'Varela Round'.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/varelaround"
 },
 {
  "name": "Nunito (font, subset)",
  "ver": "",
  "use": "The \"Rounded heavy\" font of the Text tool (a subset, renamed JumpStart Rounded heavy).",
  "copy": "Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/nunito"
 },
 {
  "name": "Baloo 2 (font, subset)",
  "ver": "",
  "use": "The \"Friendly rounded\" font of the Text tool (a subset, renamed JumpStart Friendly rounded).",
  "copy": "Copyright 2019 The Baloo 2 Project Authors (https://github.com/EkType/Baloo2)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/baloo2"
 },
 {
  "name": "Roboto Slab (font, subset)",
  "ver": "",
  "use": "The \"Slab serif\" font of the Text tool (a subset, renamed JumpStart Slab serif).",
  "copy": "Copyright 2018 The Roboto Slab Project Authors (https://github.com/googlefonts/robotoslab)",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/robotoslab"
 },
 {
  "name": "Alfa Slab One (font, subset)",
  "ver": "",
  "use": "The \"Heavy slab\" font of the Text tool, a subset renamed JumpStart Heavy slab because \"Alfa Slab One\" is a Reserved Font Name.",
  "copy": "Copyright 2016 The Alfa Slab One Project Authors (http://www.jmsole.cl | info@jmsole.cl), with Reserved Font Name \"Alfa Slab\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/alfaslabone"
 },
 {
  "name": "Abril Fatface (font, subset)",
  "ver": "",
  "use": "The \"Fancy serif\" font of the Text tool, a subset renamed JumpStart Fancy serif because \"Abril Fatface\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2011, Copyright (c) 2011, TypeTogether (www.type-together.com), with Reserved Font Names \"Abril\" and \"Abril Fatface\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/abrilfatface"
 },
 {
  "name": "Cinzel (font, subset)",
  "ver": "",
  "use": "The \"Roman capitals\" font of the Text tool (a subset, renamed JumpStart Roman capitals).",
  "copy": "Copyright 2020 The Cinzel Project Authors (https://github.com/NDISCOVER/Cinzel)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/cinzel"
 },
 {
  "name": "Ultra (font, subset)",
  "ver": "",
  "use": "The \"Poster serif\" font of the Text tool (a subset, renamed JumpStart Poster serif).",
  "copy": "Copyright (c) 2010 by Brian J. Bonislawsky DBA Astigmatic (AOETI). All rights reserved. Available under the Apache 2.0 licence.\rhttp://www.apache.org/licenses/LICENSE-2.0.html",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/ultra"
 },
 {
  "name": "Lobster (font, subset)",
  "ver": "",
  "use": "The \"Bold script\" font of the Text tool, a subset renamed JumpStart Bold script because \"Lobster\" is a Reserved Font Name.",
  "copy": "Copyright 2010 The Lobster Project Authors (https://github.com/impallari/The-Lobster-Font), with Reserved Font Name \"Lobster\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/lobster"
 },
 {
  "name": "Pacifico (font, subset)",
  "ver": "",
  "use": "The \"Surf script\" font of the Text tool (a subset, renamed JumpStart Surf script).",
  "copy": "Copyright 2018 The Pacifico Project Authors (https://github.com/googlefonts/Pacifico)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/pacifico"
 },
 {
  "name": "Dancing Script (font, subset)",
  "ver": "",
  "use": "The \"Flowing script\" font of the Text tool, a subset renamed JumpStart Flowing script because \"Dancing Script\" is a Reserved Font Name.",
  "copy": "Copyright 2016 The Dancing Script Project Authors (https://github.com/googlefonts/DancingScript), with Reserved Font Name \"Dancing Script\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/dancingscript"
 },
 {
  "name": "Permanent Marker (font, subset)",
  "ver": "",
  "use": "The \"Marker pen\" font of the Text tool (a subset, renamed JumpStart Marker pen).",
  "copy": "Copyright (c) 2010 by Font Diner, Inc. All rights reserved.",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/permanentmarker"
 },
 {
  "name": "Caveat (font, subset)",
  "ver": "",
  "use": "The \"Handwriting\" font of the Text tool (a subset, renamed JumpStart Handwriting).",
  "copy": "Copyright 2014 The Caveat Project Authors (https://github.com/googlefonts/caveat)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/caveat"
 },
 {
  "name": "Kalam (font, subset)",
  "ver": "",
  "use": "The \"Handwriting bold\" font of the Text tool (a subset, renamed JumpStart Handwriting bold).",
  "copy": "Copyright (c) 2014 Indian Type Foundry (info@indiantypefoundry.com)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/kalam"
 },
 {
  "name": "Bangers (font, subset)",
  "ver": "",
  "use": "The \"Comic book\" font of the Text tool (a subset, renamed JumpStart Comic book).",
  "copy": "Copyright 2010 The Bangers Project Authors (https://github.com/googlefonts/bangers)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/bangers"
 },
 {
  "name": "Luckiest Guy (font, subset)",
  "ver": "",
  "use": "The \"Cartoon\" font of the Text tool (a subset, renamed JumpStart Cartoon).",
  "copy": "Copyright (c) 2010 by Brian J. Bonislawsky DBA Astigmatic (AOETI). All rights reserved. Available under the Apache 2.0 licence.\rhttp://www.apache.org/licenses/LICENSE-2.0.html",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/luckiestguy"
 },
 {
  "name": "Bungee (font, subset)",
  "ver": "",
  "use": "The \"Signage\" font of the Text tool (a subset, renamed JumpStart Signage).",
  "copy": "Copyright 2023 The Bungee Project Authors (https://github.com/djrrb/Bungee)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/bungee"
 },
 {
  "name": "Titan One (font, subset)",
  "ver": "",
  "use": "The \"Chunky\" font of the Text tool, a subset renamed JumpStart Chunky because \"Titan One\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2011 Rodrigo Fuenzalida (hello@rfuenzalida.com), with Reserved Font Name \"Titan One\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/titanone"
 },
 {
  "name": "Lilita One (font, subset)",
  "ver": "",
  "use": "The \"Playful bold\" font of the Text tool, a subset renamed JumpStart Playful bold because \"Lilita One\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2011 Juan Montoreano (juan@remolacha.biz), with Reserved Font Names \"Lilita One\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/lilitaone"
 },
 {
  "name": "Chewy (font, subset)",
  "ver": "",
  "use": "The \"Bouncy\" font of the Text tool (a subset, renamed JumpStart Bouncy).",
  "copy": "Copyright (c) 2010 by Font Diner, Inc DBA Sideshow. All rights reserved.",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/chewy"
 },
 {
  "name": "Cherry Bomb One (font, subset)",
  "ver": "",
  "use": "The \"Bubble\" font of the Text tool (a subset, renamed JumpStart Bubble).",
  "copy": "Copyright 2019 The Cherry Bomb Project Authors (https://github.com/satsuyako/CherryBomb)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/cherrybombone"
 },
 {
  "name": "Creepster (font, subset)",
  "ver": "",
  "use": "The \"Spooky\" font of the Text tool, a subset renamed JumpStart Spooky because \"Creepster\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2011, Font Diner, Inc (diner@fontdiner.com), with Reserved Font Names \"Creepster\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/creepster"
 },
 {
  "name": "Orbitron (font, subset)",
  "ver": "",
  "use": "The \"Sci-fi\" font of the Text tool, a subset renamed JumpStart Sci-fi because \"Orbitron\" is a Reserved Font Name.",
  "copy": "Copyright 2018 The Orbitron Project Authors (https://github.com/theleagueof/orbitron), with Reserved Font Name: \"Orbitron\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/orbitron"
 },
 {
  "name": "Audiowide (font, subset)",
  "ver": "",
  "use": "The \"Futuristic\" font of the Text tool, a subset renamed JumpStart Futuristic because \"Audiowide\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2012 by Brian J. Bonislawsky DBA Astigmatic (AOETI) (astigma@astigmatic.com), with Reserved\rFont Name \"Audiowide\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/audiowide"
 },
 {
  "name": "Russo One (font, subset)",
  "ver": "",
  "use": "The \"Sporty\" font of the Text tool, a subset renamed JumpStart Sporty because \"Russo One\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2011-2012, Jovanny Lemonad (jovanny.ru), with Reserved Font Name \"Russo\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/russoone"
 },
 {
  "name": "Press Start 2P (font, subset)",
  "ver": "",
  "use": "The \"Pixel game\" font of the Text tool, a subset renamed JumpStart Pixel game because \"Press Start 2P\" is a Reserved Font Name.",
  "copy": "Copyright 2012 The Press Start 2P Project Authors (cody@zone38.net), with Reserved Font Name \"Press Start 2P\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/pressstart2p"
 },
 {
  "name": "Black Ops One (font, subset)",
  "ver": "",
  "use": "The \"Stamped\" font of the Text tool (a subset, renamed JumpStart Stamped).",
  "copy": "Copyright 2022 The PinyonScript Project Authors (https://github.com/SorkinType/Black-Ops)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/blackopsone"
 },
 {
  "name": "Allerta Stencil (font, subset)",
  "ver": "",
  "use": "The \"Stencil\" font of the Text tool, a subset renamed JumpStart Stencil because \"Allerta Stencil\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2009, Matt McInerney <matt@pixelspread.com> with Reserved Font Name Allerta.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/allertastencil"
 },
 {
  "name": "Saira Stencil One (font, subset)",
  "ver": "",
  "use": "The \"Stencil bold\" font of the Text tool (a subset, renamed JumpStart Stencil bold).",
  "copy": "Copyright 2019 The Saira Stencil Project Authors (https://github.com/Omnibus-Type/Saira)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/sairastencilone"
 },
 {
  "name": "UnifrakturMaguntia (font, subset)",
  "ver": "",
  "use": "The \"Old English\" font of the Text tool, a subset renamed JumpStart Old English because \"UnifrakturMaguntia\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2010 j. 'mach' wust with Reserved Font Name UnifrakturMaguntia.\nCopyright (c) 2009 Peter Wiegel.\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/unifrakturmaguntia"
 },
 {
  "name": "Pirata One (font, subset)",
  "ver": "",
  "use": "The \"Pirate blackletter\" font of the Text tool, a subset renamed JumpStart Pirate blackletter because \"Pirata One\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2012, Rodrigo Fuenzalida, Nicolas Massi (www.taip.com.ar / abc.taip.com.ar), with Reserved Font Name 'Pirata'",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/pirataone"
 },
 {
  "name": "Rye (font, subset)",
  "ver": "",
  "use": "The \"Wild West\" font of the Text tool, a subset renamed JumpStart Wild West because \"Rye\" is a Reserved Font Name.",
  "copy": "Copyright (c) 2010 by Sorkin Type Co with Reserved Font Name Rye.\r\rThis Font Software is licensed under the SIL Open Font License, Version 1.1. This license is copied below, and is also available with a FAQ at: http://scripts.sil.org/OFL",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/rye"
 },
 {
  "name": "Special Elite (font, subset)",
  "ver": "",
  "use": "The \"Typewriter\" font of the Text tool (a subset, renamed JumpStart Typewriter).",
  "copy": "Copyright (c) 2010 by Brian J. Bonislawsky DBA Astigmatic (AOETI). All rights reserved. Available under the Apache 2.0 licence.\rhttp://www.apache.org/licenses/LICENSE-2.0.html",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/specialelite"
 },
 {
  "name": "Graduate (font, subset)",
  "ver": "",
  "use": "The \"College\" font of the Text tool, a subset renamed JumpStart College because \"Graduate\" is a Reserved Font Name.",
  "copy": "Copyright 2012 The Graduate Project Authors (https://github.com/etunni/graduate) with Reserved Font Name \"Graduate\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/graduate"
 },
 {
  "name": "Staatliches (font, subset)",
  "ver": "",
  "use": "The \"Narrow caps\" font of the Text tool (a subset, renamed JumpStart Narrow caps).",
  "copy": "Copyright 2018 The Staatliches Project Authors (https://github.com/googlefonts/staatliches)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/staatliches"
 },
 {
  "name": "Poppins (font, subset)",
  "ver": "",
  "use": "The \"Geometric black\" font of the Text tool (a subset, renamed JumpStart Geometric black).",
  "copy": "Copyright 2020 The Poppins Project Authors (https://github.com/itfoundry/Poppins)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/poppins"
 },
 {
  "name": "Roboto (font, subset)",
  "ver": "",
  "use": "The \"Everyday bold\" font of the Text tool (a subset, renamed JumpStart Everyday bold).",
  "copy": "Copyright 2011 The Roboto Project Authors (https://github.com/googlefonts/roboto-classic)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/roboto"
 },
 {
  "name": "Open Sans (font, subset)",
  "ver": "",
  "use": "The \"Friendly bold\" font of the Text tool (a subset, renamed JumpStart Friendly bold).",
  "copy": "Copyright 2020 The Open Sans Project Authors (https://github.com/googlefonts/opensans)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/opensans"
 },
 {
  "name": "Raleway (font, subset)",
  "ver": "",
  "use": "The \"Elegant heavy\" font of the Text tool (a subset, renamed JumpStart Elegant heavy).",
  "copy": "Copyright 2010 The Raleway Project Authors (impallari@gmail.com), with Reserved Font Name \"Raleway\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/raleway"
 },
 {
  "name": "Work Sans (font, subset)",
  "ver": "",
  "use": "The \"Workshop heavy\" font of the Text tool (a subset, renamed JumpStart Workshop heavy).",
  "copy": "Copyright 2019 The Work Sans Project Authors (https://github.com/weiweihuanghuang/Work-Sans)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/worksans"
 },
 {
  "name": "Rubik (font, subset)",
  "ver": "",
  "use": "The \"Soft corners\" font of the Text tool (a subset, renamed JumpStart Soft corners).",
  "copy": "Copyright 2015 The Rubik Project Authors (https://github.com/googlefonts/rubik)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/rubik"
 },
 {
  "name": "Exo 2 (font, subset)",
  "ver": "",
  "use": "The \"Techno bold\" font of the Text tool (a subset, renamed JumpStart Techno bold).",
  "copy": "Copyright 2013 The Exo 2 Project Authors (https://github.com/googlefonts/Exo-2.0)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/exo2"
 },
 {
  "name": "Kanit (font, subset)",
  "ver": "",
  "use": "The \"Wide heavy\" font of the Text tool (a subset, renamed JumpStart Wide heavy).",
  "copy": "Copyright 2020 The Kanit Project Authors (https://github.com/cadsondemak/kanit)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/kanit"
 },
 {
  "name": "Barlow (font, subset)",
  "ver": "",
  "use": "The \"Road sign\" font of the Text tool (a subset, renamed JumpStart Road sign).",
  "copy": "Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/barlow"
 },
 {
  "name": "Inter (font, subset)",
  "ver": "",
  "use": "The \"Screen bold\" font of the Text tool (a subset, renamed JumpStart Screen bold).",
  "copy": "Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/inter"
 },
 {
  "name": "Fira Sans (font, subset)",
  "ver": "",
  "use": "The \"Humanist heavy\" font of the Text tool (a subset, renamed JumpStart Humanist heavy).",
  "copy": "Digitized data copyright 2012-2016, The Mozilla Foundation and Telefonica S.A.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/firasans"
 },
 {
  "name": "Josefin Sans (font, subset)",
  "ver": "",
  "use": "The \"Vintage geometric\" font of the Text tool (a subset, renamed JumpStart Vintage geometric).",
  "copy": "Copyright 2010 The Josefin Sans Project Authors (https://github.com/ThomasJockin/JosefinSansFont-master), with Reserved Font Name \"Josefin Sans\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/josefinsans"
 },
 {
  "name": "Passion One (font, subset)",
  "ver": "",
  "use": "The \"Headline\" font of the Text tool (a subset, renamed JumpStart Headline).",
  "copy": "Copyright (c) 2011 Fontstage (info@fontstage.com), with Reserved Font Name \"Passion\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/passionone"
 },
 {
  "name": "Paytone One (font, subset)",
  "ver": "",
  "use": "The \"Soft heavy\" font of the Text tool (a subset, renamed JumpStart Soft heavy).",
  "copy": "Copyright 2011 The Paytone Project Authors (https://github.com/googlefonts/paytoneFont)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/paytoneone"
 },
 {
  "name": "Bowlby One (font, subset)",
  "ver": "",
  "use": "The \"Extra fat\" font of the Text tool (a subset, renamed JumpStart Extra fat).",
  "copy": "Copyright (c) 2011 by vernon adams (vern@newtypography.co.uk), with Reserved Font Names \"Bowlby\" \"Bowlby One\" and \"Bowlby One SC\". This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: http://scripts.sil.org/OFL",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/bowlbyone"
 },
 {
  "name": "Teko (font, subset)",
  "ver": "",
  "use": "The \"Scoreboard\" font of the Text tool (a subset, renamed JumpStart Scoreboard).",
  "copy": "Copyright 2023 The Teko Project Authors (https://www.github.com/googlefonts/teko)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/teko"
 },
 {
  "name": "Rajdhani (font, subset)",
  "ver": "",
  "use": "The \"Squared\" font of the Text tool (a subset, renamed JumpStart Squared).",
  "copy": "Copyright (c) 2014 Indian Type Foundry (info@indiantypefoundry.com)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/rajdhani"
 },
 {
  "name": "Saira (font, subset)",
  "ver": "",
  "use": "The \"Racing\" font of the Text tool (a subset, renamed JumpStart Racing).",
  "copy": "Copyright 2020 The Saira Project Authors (https://github.com/Omnibus-Type/Saira)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/saira"
 },
 {
  "name": "Chakra Petch (font, subset)",
  "ver": "",
  "use": "The \"Cut corners\" font of the Text tool (a subset, renamed JumpStart Cut corners).",
  "copy": "Copyright 2018 The Chakra Petch Project Authors (https://github.com/m4rc1e/Chakra-Petch.git)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/chakrapetch"
 },
 {
  "name": "Racing Sans One (font, subset)",
  "ver": "",
  "use": "The \"Speed\" font of the Text tool (a subset, renamed JumpStart Speed).",
  "copy": "Copyright (c) 2012, Pablo Impallari (www.impallari.com|impallari@gmail.com) and Rodrigo Fuenzalida (www.rfuenzalida.com), with Reserved Font Name Racing Sans.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/racingsansone"
 },
 {
  "name": "Fugaz One (font, subset)",
  "ver": "",
  "use": "The \"Fast italic\" font of the Text tool (a subset, renamed JumpStart Fast italic).",
  "copy": "Copyright (c) 2011 by LatinoType Limitada (info@latinotype.com),  with Reserved Font Names \"Fugaz\" and \"Fugaz One\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/fugazone"
 },
 {
  "name": "Changa One (font, subset)",
  "ver": "",
  "use": "The \"Team jersey\" font of the Text tool (a subset, renamed JumpStart Team jersey).",
  "copy": "Copyright (c) 2011, Eduardo Tunni (http://www.tipo.net.ar), with Reserved Font Name \"Changa\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/changaone"
 },
 {
  "name": "Quicksand (font, subset)",
  "ver": "",
  "use": "The \"Light rounded\" font of the Text tool (a subset, renamed JumpStart Light rounded).",
  "copy": "Copyright 2019 The Quicksand Project Authors (https://github.com/andrew-paglinawan/QuicksandFamily.git), with Reserved Font Name \"Quicksand\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/quicksand"
 },
 {
  "name": "Comfortaa (font, subset)",
  "ver": "",
  "use": "The \"Round geometric\" font of the Text tool (a subset, renamed JumpStart Round geometric).",
  "copy": "Copyright 2011 The Comfortaa Project Authors (https://github.com/alexeiva/comfortaa), with Reserved Font Name \"Comfortaa\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/comfortaa"
 },
 {
  "name": "M PLUS Rounded 1c (font, subset)",
  "ver": "",
  "use": "The \"Round black\" font of the Text tool (a subset, renamed JumpStart Round black).",
  "copy": "Copyright 2016 The Rounded M+ Project Authors.",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/ofl/mplusrounded1c"
 },
 {
  "name": "Sniglet (font, subset)",
  "ver": "",
  "use": "The \"Puffy\" font of the Text tool (a subset, renamed JumpStart Puffy).",
  "copy": "Copyright (c) 2008, Haley Fiege (haley@kingdomofawesome.com),  Copyright (c) 2012, Brenda Gallo (gbrenda1987@gmail.com) Copyright (c) 2013, Pablo Impallari (www.impallari.com|impallari@gmail.com),  with no Reserved Font Name.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/sniglet"
 },
 {
  "name": "DynaPuff (font, subset)",
  "ver": "",
  "use": "The \"Puffy cartoon\" font of the Text tool (a subset, renamed JumpStart Puffy cartoon).",
  "copy": "Copyright 2021 The DynaPuff Project Authors (https://github.com/googlefonts/dynapuff)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/dynapuff"
 },
 {
  "name": "Grandstander (font, subset)",
  "ver": "",
  "use": "The \"Kid bold\" font of the Text tool (a subset, renamed JumpStart Kid bold).",
  "copy": "Copyright 2020 The Grandstander Project Authors (https://github.com/Etcetera-Type-Co/Grandstander)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/grandstander"
 },
 {
  "name": "Gluten (font, subset)",
  "ver": "",
  "use": "The \"Doughy\" font of the Text tool (a subset, renamed JumpStart Doughy).",
  "copy": "Copyright 2020 The Gluten Project Authors (https://github.com/Etcetera-Type-Co/Gluten)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/gluten"
 },
 {
  "name": "Coiny (font, subset)",
  "ver": "",
  "use": "The \"Coin round\" font of the Text tool (a subset, renamed JumpStart Coin round).",
  "copy": "Copyright (c) 2015, Marcelo Magalhaes",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/coiny"
 },
 {
  "name": "Mochiy Pop One (font, subset)",
  "ver": "",
  "use": "The \"Pop round\" font of the Text tool (a subset, renamed JumpStart Pop round).",
  "copy": "Copyright 2020 The MochiyPop Project Authors (https://github.com/fontdasu/Mochiypop)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/mochiypopone"
 },
 {
  "name": "Concert One (font, subset)",
  "ver": "",
  "use": "The \"Concert poster\" font of the Text tool (a subset, renamed JumpStart Concert poster).",
  "copy": "Copyright (c) 2011, 2011 Johan Kallas (johankallas@gmail.com), Copyright (c) 2011, 2011 Mihkel Virkus (mihkelvirkus@gmail.com), with Reserved Font Name Concert.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/concertone"
 },
 {
  "name": "Gorditas (font, subset)",
  "ver": "",
  "use": "The \"Chubby\" font of the Text tool (a subset, renamed JumpStart Chubby).",
  "copy": "Copyright (c) 2011, Gustavo Dipre (gbrenda1987@gmail.com), with Reserved Font Name \"Gorditas\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/gorditas"
 },
 {
  "name": "Bubblegum Sans (font, subset)",
  "ver": "",
  "use": "The \"Bubblegum\" font of the Text tool (a subset, renamed JumpStart Bubblegum).",
  "copy": "Copyright (c) 2011 Angel Koziupa (sudtipos@sudtipos.com), Copyright (c) 2011 Alejandro Paul (sudtipos@sudtipos.com), with Reserved Font Name \"Bubblegum Sans\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/bubblegumsans"
 },
 {
  "name": "Satisfy (font, subset)",
  "ver": "",
  "use": "The \"Signature\" font of the Text tool (a subset, renamed JumpStart Signature).",
  "copy": "Copyright (c) 2011 by Font Diner, Inc. All rights reserved.",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/satisfy"
 },
 {
  "name": "Great Vibes (font, subset)",
  "ver": "",
  "use": "The \"Wedding script\" font of the Text tool (a subset, renamed JumpStart Wedding script).",
  "copy": "Copyright 2010 The Great Vibes Pro Project Authors (https://github.com/googlefonts/great-vibes)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/greatvibes"
 },
 {
  "name": "Kaushan Script (font, subset)",
  "ver": "",
  "use": "The \"Brush script\" font of the Text tool (a subset, renamed JumpStart Brush script).",
  "copy": "Copyright (c) 2011, Pablo Impallari (www.impallari.com|impallari@gmail.com), Copyright (c) 2011, Igino Marini. (www.ikern.com|mail@iginomarini.com), with Reserved Font Name Kaushan Script.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/kaushanscript"
 },
 {
  "name": "Yellowtail (font, subset)",
  "ver": "",
  "use": "The \"Retro script\" font of the Text tool (a subset, renamed JumpStart Retro script).",
  "copy": "Copyright (c) 2011 by Brian J. Bonislawsky DBA Astigmatic (AOETI). All rights reserved. Available under the Apache 2.0 licence.\nhttp://www.apache.org/licenses/LICENSE-2.0.html",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/yellowtail"
 },
 {
  "name": "Cookie (font, subset)",
  "ver": "",
  "use": "The \"Bakery script\" font of the Text tool (a subset, renamed JumpStart Bakery script).",
  "copy": "Copyright (c) 2011 by Ania Kruk (hello@aniakruk.com), with Reserved Font Name Cookie.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/cookie"
 },
 {
  "name": "Courgette (font, subset)",
  "ver": "",
  "use": "The \"Neat script\" font of the Text tool (a subset, renamed JumpStart Neat script).",
  "copy": "Copyright (c) 2012, Sorkin Type Co (www.sorkintype.com) with Reserved Font Name \"Courgette\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/courgette"
 },
 {
  "name": "Indie Flower (font, subset)",
  "ver": "",
  "use": "The \"Doodle\" font of the Text tool (a subset, renamed JumpStart Doodle).",
  "copy": "Copyright 2010 The Indie Flower Authors (kimberlygeswein.com)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/indieflower"
 },
 {
  "name": "Gochi Hand (font, subset)",
  "ver": "",
  "use": "The \"Kid handwriting\" font of the Text tool (a subset, renamed JumpStart Kid handwriting).",
  "copy": "Copyright (c) 2011, Huerta Tipografica (www.huertatipografica.com.ar),  with Reserved Font Names \"Gochi\" and \"Gochi Hand\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/gochihand"
 },
 {
  "name": "Patrick Hand (font, subset)",
  "ver": "",
  "use": "The \"Neat handwriting\" font of the Text tool (a subset, renamed JumpStart Neat handwriting).",
  "copy": "Copyright (c) 2012 Patrick Wagesreiter (mail@patrickwagesreiter.at)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/patrickhand"
 },
 {
  "name": "Comic Neue (font, subset)",
  "ver": "",
  "use": "The \"Comic lettering\" font of the Text tool (a subset, renamed JumpStart Comic lettering).",
  "copy": "Copyright 2014 The Comic Neue Project Authors (https://github.com/crozynski/comicneue)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/comicneue"
 },
 {
  "name": "Gloria Hallelujah (font, subset)",
  "ver": "",
  "use": "The \"Notebook\" font of the Text tool (a subset, renamed JumpStart Notebook).",
  "copy": "Copyright (c) 2010, Kimberly Geswein (kimberlygeswein.com)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/gloriahallelujah"
 },
 {
  "name": "Amatic SC (font, subset)",
  "ver": "",
  "use": "The \"Tall hand caps\" font of the Text tool (a subset, renamed JumpStart Tall hand caps).",
  "copy": "Copyright 2015 The Amatic SC Project Authors (https://github.com/googlefonts/AmaticSC)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/amaticsc"
 },
 {
  "name": "Architects Daughter (font, subset)",
  "ver": "",
  "use": "The \"Blueprint hand\" font of the Text tool (a subset, renamed JumpStart Blueprint hand).",
  "copy": "Copyright (c) 2010, Kimberly Geswein (kimberlygeswein.com)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/architectsdaughter"
 },
 {
  "name": "Schoolbell (font, subset)",
  "ver": "",
  "use": "The \"Chalkboard\" font of the Text tool (a subset, renamed JumpStart Chalkboard).",
  "copy": "Copyright (c) 2010 by Font Diner, Inc. All rights reserved.",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/schoolbell"
 },
 {
  "name": "Just Another Hand (font, subset)",
  "ver": "",
  "use": "The \"Quick note\" font of the Text tool (a subset, renamed JumpStart Quick note).",
  "copy": "Copyright (c) 2010 by Brian J. Bonislawsky DBA Astigmatic (AOETI). All rights reserved. Available under the Apache 2.0 licence. http://www.apache.org/licenses/LICENSE-2.0.html",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/justanotherhand"
 },
 {
  "name": "Rock Salt (font, subset)",
  "ver": "",
  "use": "The \"Rough marker\" font of the Text tool (a subset, renamed JumpStart Rough marker).",
  "copy": "Copyright (c) 2010 by Font Diner, Inc DBA Sideshow. All rights reserved.",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/rocksalt"
 },
 {
  "name": "Chicle (font, subset)",
  "ver": "",
  "use": "The \"Candy wrapper\" font of the Text tool (a subset, renamed JumpStart Candy wrapper).",
  "copy": "Copyright (c) 2007 Angel Koziupa (sudtipos@sudtipos.com), Copyright (c) 2007 Alejandro Paul (sudtipos@sudtipos.com), with Reserved Font Name \"Chicle\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/chicle"
 },
 {
  "name": "Freckle Face (font, subset)",
  "ver": "",
  "use": "The \"Freckles\" font of the Text tool (a subset, renamed JumpStart Freckles).",
  "copy": "Copyright (c) 2012 by Brian J. Bonislawsky DBA Astigmatic (AOETI) (astigma@astigmatic.com), with Reserved Font Name \"Freckle Face\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/freckleface"
 },
 {
  "name": "Merriweather (font, subset)",
  "ver": "",
  "use": "The \"Book serif\" font of the Text tool (a subset, renamed JumpStart Book serif).",
  "copy": "Copyright 2024 The Merriweather Project Authors (https://github.com/EbenSorkin/Merriweather4) with Reserved Font Name \"Merriweather\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/merriweather"
 },
 {
  "name": "Playfair Display (font, subset)",
  "ver": "",
  "use": "The \"Magazine serif\" font of the Text tool (a subset, renamed JumpStart Magazine serif).",
  "copy": "Copyright 2017 The Playfair Display Project Authors (https://github.com/clauseggers/Playfair-Display), with Reserved Font Name \"Playfair Display\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/playfairdisplay"
 },
 {
  "name": "Lora (font, subset)",
  "ver": "",
  "use": "The \"Story serif\" font of the Text tool (a subset, renamed JumpStart Story serif).",
  "copy": "Copyright 2011 The Lora Project Authors (https://github.com/cyrealtype/Lora-Cyrillic), with Reserved Font Name \"Lora\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/lora"
 },
 {
  "name": "Bitter (font, subset)",
  "ver": "",
  "use": "The \"Sturdy slab\" font of the Text tool (a subset, renamed JumpStart Sturdy slab).",
  "copy": "Copyright 2011 The Bitter Project Authors (https://github.com/solmatas/BitterPro)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/bitter"
 },
 {
  "name": "Zilla Slab (font, subset)",
  "ver": "",
  "use": "The \"Newspaper slab\" font of the Text tool (a subset, renamed JumpStart Newspaper slab).",
  "copy": "Copyright 2017, The Mozilla Foundation",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/zillaslab"
 },
 {
  "name": "Arvo (font, subset)",
  "ver": "",
  "use": "The \"Geometric slab\" font of the Text tool (a subset, renamed JumpStart Geometric slab).",
  "copy": "Copyright (c) 2010 by Anton Koovit.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/arvo"
 },
 {
  "name": "EB Garamond (font, subset)",
  "ver": "",
  "use": "The \"Classic book\" font of the Text tool (a subset, renamed JumpStart Classic book).",
  "copy": "Copyright 2017 The EB Garamond Project Authors (https://github.com/octaviopardo/EBGaramond12)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/ebgaramond"
 },
 {
  "name": "Old Standard TT (font, subset)",
  "ver": "",
  "use": "The \"Victorian\" font of the Text tool (a subset, renamed JumpStart Victorian).",
  "copy": "Copyright 2011 The Old Standard Project Authors (amkryukov@gmail.com)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/oldstandardtt"
 },
 {
  "name": "Bevan (font, subset)",
  "ver": "",
  "use": "The \"Heavy poster serif\" font of the Text tool (a subset, renamed JumpStart Heavy poster serif).",
  "copy": "Copyright 2016 The Bevan Project Authors (https://github.com/googlefonts/BevanFont)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/bevan"
 },
 {
  "name": "Yeseva One (font, subset)",
  "ver": "",
  "use": "The \"Fashion serif\" font of the Text tool (a subset, renamed JumpStart Fashion serif).",
  "copy": "Copyright 2012 The Yeseva One Project Authors (lemonad@jovanny.ru), with Reserved Font Name \"Yeseva\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/yesevaone"
 },
 {
  "name": "Diplomata (font, subset)",
  "ver": "",
  "use": "The \"Wide fancy\" font of the Text tool (a subset, renamed JumpStart Wide fancy).",
  "copy": "Copyright 2011 The Diplomata Project Authors (https://github.com/etunni/diplomata), with Reserved Font Name \"Diplomata\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/diplomata"
 },
 {
  "name": "Holtwood One SC (font, subset)",
  "ver": "",
  "use": "The \"Woodtype\" font of the Text tool (a subset, renamed JumpStart Woodtype).",
  "copy": "Copyright 2011 The Holtwood Project Authors (https://github.com/googlefonts/HoltwoodFont)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/holtwoodonesc"
 },
 {
  "name": "Patua One (font, subset)",
  "ver": "",
  "use": "The \"Friendly slab\" font of the Text tool (a subset, renamed JumpStart Friendly slab).",
  "copy": "Copyright (c) 2011 by LatinoType Limitada (info@latinotype.com),  with Reserved Font Names \"Patua\" and \"Patua One\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/patuaone"
 },
 {
  "name": "Space Mono (font, subset)",
  "ver": "",
  "use": "The \"Space code\" font of the Text tool (a subset, renamed JumpStart Space code).",
  "copy": "Copyright 2016 The Space Mono Project Authors (https://github.com/googlefonts/spacemono)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/spacemono"
 },
 {
  "name": "Roboto Mono (font, subset)",
  "ver": "",
  "use": "The \"Code\" font of the Text tool (a subset, renamed JumpStart Code).",
  "copy": "Copyright 2015 The Roboto Mono Project Authors (https://github.com/googlefonts/robotomono)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/robotomono"
 },
 {
  "name": "Share Tech Mono (font, subset)",
  "ver": "",
  "use": "The \"Terminal\" font of the Text tool (a subset, renamed JumpStart Terminal).",
  "copy": "Copyright (c) 2012, Carrois Type Design, Ralph du Carrois (post@carrois.com www.carrois.com), with Reserved Font Name 'Share'",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/sharetechmono"
 },
 {
  "name": "VT323 (font, subset)",
  "ver": "",
  "use": "The \"Retro computer\" font of the Text tool (a subset, renamed JumpStart Retro computer).",
  "copy": "Copyright 2011, The VT323 Project Authors (peter.hull@oikoi.com)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/vt323"
 },
 {
  "name": "Silkscreen (font, subset)",
  "ver": "",
  "use": "The \"Tiny pixels\" font of the Text tool (a subset, renamed JumpStart Tiny pixels).",
  "copy": "Copyright 2001 The Silkscreen Project Authors (https://github.com/googlefonts/silkscreen)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/silkscreen"
 },
 {
  "name": "Major Mono Display (font, subset)",
  "ver": "",
  "use": "The \"Display mono\" font of the Text tool (a subset, renamed JumpStart Display mono).",
  "copy": "Copyright 2018 The Major Mono Project Authors (https://github.com/googlefonts/majormono)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/majormonodisplay"
 },
 {
  "name": "Wallpoet (font, subset)",
  "ver": "",
  "use": "The \"Digital stencil\" font of the Text tool (a subset, renamed JumpStart Digital stencil).",
  "copy": "Copyright (c) 2011 by Lars Berggren. All rights reserved.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/wallpoet"
 },
 {
  "name": "Iceland (font, subset)",
  "ver": "",
  "use": "The \"Ice digital\" font of the Text tool (a subset, renamed JumpStart Ice digital).",
  "copy": "Copyright (c) 2011, Cyreal (www.cyreal.org) with Reserved Font Name \"Iceland\".  This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: http://scripts.sil.org/OFL",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/iceland"
 },
 {
  "name": "Gugi (font, subset)",
  "ver": "",
  "use": "The \"Robot\" font of the Text tool (a subset, renamed JumpStart Robot).",
  "copy": "Copyright (c) 2017 by TAE System & Typefaces Co.. All rights reserved.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/gugi"
 },
 {
  "name": "Shrikhand (font, subset)",
  "ver": "",
  "use": "The \"Retro bold italic\" font of the Text tool (a subset, renamed JumpStart Retro bold italic).",
  "copy": "Copyright (c) 2015 Jonny Pinhorn (jonpinhorn.typedesign@gmail.com)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/shrikhand"
 },
 {
  "name": "Righteous (font, subset)",
  "ver": "",
  "use": "The \"Retro arcade\" font of the Text tool (a subset, renamed JumpStart Retro arcade).",
  "copy": "Copyright (c) 2011 by Brian J. Bonislawsky DBA Astigmatic (AOETI) (astigma@astigmatic.com), with Reserved Font Name \"Righteous\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/righteous"
 },
 {
  "name": "Fascinate (font, subset)",
  "ver": "",
  "use": "The \"Art deco\" font of the Text tool (a subset, renamed JumpStart Art deco).",
  "copy": "Copyright (c) 2011 by Brian J. Bonislawsky DBA Astigmatic (AOETI) (astigma@astigmatic.com), with Reserved Font Name \"Fascinate\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/fascinate"
 },
 {
  "name": "Faster One (font, subset)",
  "ver": "",
  "use": "The \"Speed lines\" font of the Text tool (a subset, renamed JumpStart Speed lines).",
  "copy": "Copyright 2012 The Faster Project Authors (https://github.com/etunni/faster), with Reserved Font Name 'Faster'",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/fasterone"
 },
 {
  "name": "Knewave (font, subset)",
  "ver": "",
  "use": "The \"Paint brush\" font of the Text tool (a subset, renamed JumpStart Paint brush).",
  "copy": "Copyright (c) 2011 by Tyler Finck. All rights reserved.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/knewave"
 },
 {
  "name": "Sigmar (font, subset)",
  "ver": "",
  "use": "The \"Super heavy\" font of the Text tool (a subset, renamed JumpStart Super heavy).",
  "copy": "Copyright 2011 The Sigmar One Project Authors (https://github.com/googlefonts/sigmarone)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/sigmar"
 },
 {
  "name": "Bagel Fat One (font, subset)",
  "ver": "",
  "use": "The \"Bagel\" font of the Text tool (a subset, renamed JumpStart Bagel).",
  "copy": "Copyright 2022 The Bagel Fat Project Authors (https://github.com/JAMO-TYPEFACE/BagelFat)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/bagelfatone"
 },
 {
  "name": "Rubik Bubbles (font, subset)",
  "ver": "",
  "use": "The \"Bubbles\" font of the Text tool (a subset, renamed JumpStart Bubbles).",
  "copy": "Copyright 2020 The Rubik Filtered Project Authors (https://github.com/NaN-xyz/Rubik-Filtered)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/rubikbubbles"
 },
 {
  "name": "Rubik Mono One (font, subset)",
  "ver": "",
  "use": "The \"Block caps\" font of the Text tool (a subset, renamed JumpStart Block caps).",
  "copy": "Copyright 2015 The Rubik Project Authors (mail@hubertfischer.com)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/rubikmonoone"
 },
 {
  "name": "Nosifer (font, subset)",
  "ver": "",
  "use": "The \"Dripping\" font of the Text tool (a subset, renamed JumpStart Dripping).",
  "copy": "Copyright (c) 2011, Typomondo, with Reserved Font Name \"Nosifer\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/nosifer"
 },
 {
  "name": "Eater (font, subset)",
  "ver": "",
  "use": "The \"Monster bite\" font of the Text tool (a subset, renamed JumpStart Monster bite).",
  "copy": "Copyright (c) 2011, Typomondo, with Reserved Font Name \"Eater\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/eater"
 },
 {
  "name": "Butcherman (font, subset)",
  "ver": "",
  "use": "The \"Horror\" font of the Text tool (a subset, renamed JumpStart Horror).",
  "copy": "Copyright (c) 2011, Typomondo, with Reserved Font Name  \"Butcherman\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/butcherman"
 },
 {
  "name": "Bigshot One (font, subset)",
  "ver": "",
  "use": "The \"Circus\" font of the Text tool (a subset, renamed JumpStart Circus).",
  "copy": "Copyright (c) 2011 by Gesine Todt. All rights reserved.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/bigshotone"
 },
 {
  "name": "Lemon (font, subset)",
  "ver": "",
  "use": "The \"Lemonade\" font of the Text tool (a subset, renamed JumpStart Lemonade).",
  "copy": "Copyright 2011 The Lemon Project Authors (https://github.com/etunni/lemon) with Reserved Font Name \"Lemon\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/lemon"
 },
 {
  "name": "Boogaloo (font, subset)",
  "ver": "",
  "use": "The \"Groovy\" font of the Text tool (a subset, renamed JumpStart Groovy).",
  "copy": "Copyright (c) 2011, John Vargas Beltran (www.johnvargasbeltran.com|john.vargasbeltran@gmail.com), with Reserved Font Name \"Boogaloo\".",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/boogaloo"
 },
 {
  "name": "Londrina Solid (font, subset)",
  "ver": "",
  "use": "The \"Hand-cut\" font of the Text tool (a subset, renamed JumpStart Hand-cut).",
  "copy": "Copyright 2011 The Londrina Solid Authors (https://github.com/marcelommp/Londrina-Typeface), with Reserved Font Name \"Londrina Solid\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/londrinasolid"
 },
 {
  "name": "Mystery Quest (font, subset)",
  "ver": "",
  "use": "The \"Mystery\" font of the Text tool (a subset, renamed JumpStart Mystery).",
  "copy": "Copyright (c) 2012 by Font Diner, Inc DBA Sideshow (diner@fontdiner.com) with Reseved Font Name \"Mystery Quest\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/mysteryquest"
 },
 {
  "name": "Jolly Lodger (font, subset)",
  "ver": "",
  "use": "The \"Pirate\" font of the Text tool (a subset, renamed JumpStart Pirate).",
  "copy": "Copyright (c) 2012 by Font Diner, Inc (diner@fontdiner.com) with Reseved Font Name \"Jolly Lodger\"",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/jollylodger"
 },
 {
  "name": "Fontdiner Swanky (font, subset)",
  "ver": "",
  "use": "The \"Diner\" font of the Text tool (a subset, renamed JumpStart Diner).",
  "copy": "Copyright (c) 2010 by Font Diner, Inc. All rights reserved.",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/fontdinerswanky"
 },
 {
  "name": "Sancreek (font, subset)",
  "ver": "",
  "use": "The \"Saloon\" font of the Text tool (a subset, renamed JumpStart Saloon).",
  "copy": "Copyright 2011 The Sancreek Project Authors (https://github.com/googlefonts/sancreek)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/sancreek"
 },
 {
  "name": "Ewert (font, subset)",
  "ver": "",
  "use": "The \"Wanted poster\" font of the Text tool (a subset, renamed JumpStart Wanted poster).",
  "copy": "Copyright (c) 2011, Johan Kallas (johankallas@gmail.com), Copyright (c) 2011 Mihkel Virkus (mihkelvirkus@gmail.com) with Reserved Font Name Ewert.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/ewert"
 },
 {
  "name": "Smokum (font, subset)",
  "ver": "",
  "use": "The \"Cowboy\" font of the Text tool (a subset, renamed JumpStart Cowboy).",
  "copy": "Copyright (c) 2011 by Brian J. Bonislawsky DBA Astigmatic (AOETI). All rights reserved. Available under the Apache 2.0 licence.\nhttp://www.apache.org/licenses/LICENSE-2.0.html",
  "lic": "Apache License 2.0",
  "text": "apache",
  "url": "https://github.com/google/fonts/tree/main/apache/smokum"
 },
 {
  "name": "Protest Guerrilla (font, subset)",
  "ver": "",
  "use": "The \"Spray stencil\" font of the Text tool (a subset, renamed JumpStart Spray stencil).",
  "copy": "Copyright 2020 The Protest Project Authors (https://github.com/octaviopardo/Protest)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/protestguerrilla"
 },
 {
  "name": "Grenze (font, subset)",
  "ver": "",
  "use": "The \"Gothic serif\" font of the Text tool (a subset, renamed JumpStart Gothic serif).",
  "copy": "Copyright 2019, The Grenze Project Authors (https://github.com/Omnibus-Type/Grenze)",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/google/fonts/tree/main/ofl/grenze"
 },
 {
  "name": "three.js r128",
  "ver": "r128",
  "use": "The 3D views of the Floor Planner (Architect → Floor Planner), which was made with this version.",
  "copy": "Copyright © 2010-2021 three.js authors",
  "lic": "MIT",
  "text": "mit-three",
  "url": "https://github.com/mrdoob/three.js/tree/r128"
 },
 {
  "name": "IBM Plex Sans and IBM Plex Mono (fonts)",
  "ver": "",
  "use": "The interface lettering. The font files are part of the app; nothing is loaded from the web.",
  "copy": "Copyright © 2017 IBM Corp.",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/IBM/plex"
 },
 {
  "name": "Barlow Condensed (font)",
  "ver": "",
  "use": "The headings.",
  "copy": "Copyright 2017 The Barlow Project Authors",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/jpt/barlow"
 },
 {
  "name": "Chakra Petch (font)",
  "ver": "",
  "use": "The lettering of the FlexiGen and Mesh to STEP helper pages.",
  "copy": "Copyright 2018 The Chakra Petch Project Authors",
  "lic": "SIL Open Font License 1.1",
  "text": "ofl",
  "url": "https://github.com/m4rc1e/Chakra-Petch"
 }
];
export const LICENSE_TEXTS = {
 "mit-human": "MIT License\n\nCopyright (c) 2021 Vladimir Mandic\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the \"Software\"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.\n",
 "apache": "\n                                 Apache License\n                           Version 2.0, January 2004\n                        http://www.apache.org/licenses/\n\n   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION\n\n   1. Definitions.\n\n      \"License\" shall mean the terms and conditions for use, reproduction,\n      and distribution as defined by Sections 1 through 9 of this document.\n\n      \"Licensor\" shall mean the copyright owner or entity authorized by\n      the copyright owner that is granting the License.\n\n      \"Legal Entity\" shall mean the union of the acting entity and all\n      other entities that control, are controlled by, or are under common\n      control with that entity. For the purposes of this definition,\n      \"control\" means (i) the power, direct or indirect, to cause the\n      direction or management of such entity, whether by contract or\n      otherwise, or (ii) ownership of fifty percent (50%) or more of the\n      outstanding shares, or (iii) beneficial ownership of such entity.\n\n      \"You\" (or \"Your\") shall mean an individual or Legal Entity\n      exercising permissions granted by this License.\n\n      \"Source\" form shall mean the preferred form for making modifications,\n      including but not limited to software source code, documentation\n      source, and configuration files.\n\n      \"Object\" form shall mean any form resulting from mechanical\n      transformation or translation of a Source form, including but\n      not limited to compiled object code, generated documentation,\n      and conversions to other media types.\n\n      \"Work\" shall mean the work of authorship, whether in Source or\n      Object form, made available under the License, as indicated by a\n      copyright notice that is included in or attached to the work\n      (an example is provided in the Appendix below).\n\n      \"Derivative Works\" shall mean any work, whether in Source or Object\n      form, that is based on (or derived from) the Work and for which the\n      editorial revisions, annotations, elaborations, or other modifications\n      represent, as a whole, an original work of authorship. For the purposes\n      of this License, Derivative Works shall not include works that remain\n      separable from, or merely link (or bind by name) to the interfaces of,\n      the Work and Derivative Works thereof.\n\n      \"Contribution\" shall mean any work of authorship, including\n      the original version of the Work and any modifications or additions\n      to that Work or Derivative Works thereof, that is intentionally\n      submitted to Licensor for inclusion in the Work by the copyright owner\n      or by an individual or Legal Entity authorized to submit on behalf of\n      the copyright owner. For the purposes of this definition, \"submitted\"\n      means any form of electronic, verbal, or written communication sent\n      to the Licensor or its representatives, including but not limited to\n      communication on electronic mailing lists, source code control systems,\n      and issue tracking systems that are managed by, or on behalf of, the\n      Licensor for the purpose of discussing and improving the Work, but\n      excluding communication that is conspicuously marked or otherwise\n      designated in writing by the copyright owner as \"Not a Contribution.\"\n\n      \"Contributor\" shall mean Licensor and any individual or Legal Entity\n      on behalf of whom a Contribution has been received by Licensor and\n      subsequently incorporated within the Work.\n\n   2. Grant of Copyright License. Subject to the terms and conditions of\n      this License, each Contributor hereby grants to You a perpetual,\n      worldwide, non-exclusive, no-charge, royalty-free, irrevocable\n      copyright license to reproduce, prepare Derivative Works of,\n      publicly display, publicly perform, sublicense, and distribute the\n      Work and such Derivative Works in Source or Object form.\n\n   3. Grant of Patent License. Subject to the terms and conditions of\n      this License, each Contributor hereby grants to You a perpetual,\n      worldwide, non-exclusive, no-charge, royalty-free, irrevocable\n      (except as stated in this section) patent license to make, have made,\n      use, offer to sell, sell, import, and otherwise transfer the Work,\n      where such license applies only to those patent claims licensable\n      by such Contributor that are necessarily infringed by their\n      Contribution(s) alone or by combination of their Contribution(s)\n      with the Work to which such Contribution(s) was submitted. If You\n      institute patent litigation against any entity (including a\n      cross-claim or counterclaim in a lawsuit) alleging that the Work\n      or a Contribution incorporated within the Work constitutes direct\n      or contributory patent infringement, then any patent licenses\n      granted to You under this License for that Work shall terminate\n      as of the date such litigation is filed.\n\n   4. Redistribution. You may reproduce and distribute copies of the\n      Work or Derivative Works thereof in any medium, with or without\n      modifications, and in Source or Object form, provided that You\n      meet the following conditions:\n\n      (a) You must give any other recipients of the Work or\n          Derivative Works a copy of this License; and\n\n      (b) You must cause any modified files to carry prominent notices\n          stating that You changed the files; and\n\n      (c) You must retain, in the Source form of any Derivative Works\n          that You distribute, all copyright, patent, trademark, and\n          attribution notices from the Source form of the Work,\n          excluding those notices that do not pertain to any part of\n          the Derivative Works; and\n\n      (d) If the Work includes a \"NOTICE\" text file as part of its\n          distribution, then any Derivative Works that You distribute must\n          include a readable copy of the attribution notices contained\n          within such NOTICE file, excluding those notices that do not\n          pertain to any part of the Derivative Works, in at least one\n          of the following places: within a NOTICE text file distributed\n          as part of the Derivative Works; within the Source form or\n          documentation, if provided along with the Derivative Works; or,\n          within a display generated by the Derivative Works, if and\n          wherever such third-party notices normally appear. The contents\n          of the NOTICE file are for informational purposes only and\n          do not modify the License. You may add Your own attribution\n          notices within Derivative Works that You distribute, alongside\n          or as an addendum to the NOTICE text from the Work, provided\n          that such additional attribution notices cannot be construed\n          as modifying the License.\n\n      You may add Your own copyright statement to Your modifications and\n      may provide additional or different license terms and conditions\n      for use, reproduction, or distribution of Your modifications, or\n      for any such Derivative Works as a whole, provided Your use,\n      reproduction, and distribution of the Work otherwise complies with\n      the conditions stated in this License.\n\n   5. Submission of Contributions. Unless You explicitly state otherwise,\n      any Contribution intentionally submitted for inclusion in the Work\n      by You to the Licensor shall be under the terms and conditions of\n      this License, without any additional terms or conditions.\n      Notwithstanding the above, nothing herein shall supersede or modify\n      the terms of any separate license agreement you may have executed\n      with Licensor regarding such Contributions.\n\n   6. Trademarks. This License does not grant permission to use the trade\n      names, trademarks, service marks, or product names of the Licensor,\n      except as required for reasonable and customary use in describing the\n      origin of the Work and reproducing the content of the NOTICE file.\n\n   7. Disclaimer of Warranty. Unless required by applicable law or\n      agreed to in writing, Licensor provides the Work (and each\n      Contributor provides its Contributions) on an \"AS IS\" BASIS,\n      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or\n      implied, including, without limitation, any warranties or conditions\n      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A\n      PARTICULAR PURPOSE. You are solely responsible for determining the\n      appropriateness of using or redistributing the Work and assume any\n      risks associated with Your exercise of permissions under this License.\n\n   8. Limitation of Liability. In no event and under no legal theory,\n      whether in tort (including negligence), contract, or otherwise,\n      unless required by applicable law (such as deliberate and grossly\n      negligent acts) or agreed to in writing, shall any Contributor be\n      liable to You for damages, including any direct, indirect, special,\n      incidental, or consequential damages of any character arising as a\n      result of this License or out of the use or inability to use the\n      Work (including but not limited to damages for loss of goodwill,\n      work stoppage, computer failure or malfunction, or any and all\n      other commercial damages or losses), even if such Contributor\n      has been advised of the possibility of such damages.\n\n   9. Accepting Warranty or Additional Liability. While redistributing\n      the Work or Derivative Works thereof, You may choose to offer,\n      and charge a fee for, acceptance of support, warranty, indemnity,\n      or other liability obligations and/or rights consistent with this\n      License. However, in accepting such obligations, You may act only\n      on Your own behalf and on Your sole responsibility, not on behalf\n      of any other Contributor, and only if You agree to indemnify,\n      defend, and hold each Contributor harmless for any liability\n      incurred by, or claims asserted against, such Contributor by reason\n      of your accepting any such warranty or additional liability.\n\n   END OF TERMS AND CONDITIONS\n\n   APPENDIX: How to apply the Apache License to your work.\n\n      To apply the Apache License to your work, attach the following\n      boilerplate notice, with the fields enclosed by brackets \"[]\"\n      replaced with your own identifying information. (Don't include\n      the brackets!)  The text should be enclosed in the appropriate\n      comment syntax for the file format. We also recommend that a\n      file or class name and description of purpose be included on the\n      same \"printed page\" as the copyright notice for easier\n      identification within third-party archives.\n\n   Copyright [yyyy] [name of copyright owner]\n\n   Licensed under the Apache License, Version 2.0 (the \"License\");\n   you may not use this file except in compliance with the License.\n   You may obtain a copy of the License at\n\n       http://www.apache.org/licenses/LICENSE-2.0\n\n   Unless required by applicable law or agreed to in writing, software\n   distributed under the License is distributed on an \"AS IS\" BASIS,\n   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.\n   See the License for the specific language governing permissions and\n   limitations under the License.\n",
 "mit-three": "The MIT License\n\nCopyright © 2010-2024 three.js authors\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the \"Software\"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in\nall copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN\nTHE SOFTWARE.\n",
 "mit-replicad": "Copyright 2023 QuaroTech Sàrl\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.\n",
 "mit-opentype": "The MIT License (MIT)\n\nCopyright (c) 2020 Frederik De Bleser\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of\nthis software and associated documentation files (the \"Software\"), to deal in\nthe Software without restriction, including without limitation the rights to\nuse, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of\nthe Software, and to permit persons to whom the Software is furnished to do so,\nsubject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS\nFOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR\nCOPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER\nIN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN\nCONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.\n",
 "isc": "ISC License\n\nCopyright (c) 2022, Vladimir Agafonkin\n\nPermission to use, copy, modify, and/or distribute this software for any purpose\nwith or without fee is hereby granted, provided that the above copyright notice\nand this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH\nREGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND\nFITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,\nINDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS\nOF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER\nTORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF\nTHIS SOFTWARE.\n",
 "lgpl": "                  GNU LESSER GENERAL PUBLIC LICENSE\n                       Version 2.1, February 1999\n\n Copyright (C) 1991, 1999 Free Software Foundation, Inc.\n 51 Franklin Street, Fifth Floor, Boston, MA  02110-1301  USA\n Everyone is permitted to copy and distribute verbatim copies\n of this license document, but changing it is not allowed.\n\n[This is the first released version of the Lesser GPL.  It also counts\n as the successor of the GNU Library Public License, version 2, hence\n the version number 2.1.]\n\n                            Preamble\n\n  The licenses for most software are designed to take away your\nfreedom to share and change it.  By contrast, the GNU General Public\nLicenses are intended to guarantee your freedom to share and change\nfree software--to make sure the software is free for all its users.\n\n  This license, the Lesser General Public License, applies to some\nspecially designated software packages--typically libraries--of the\nFree Software Foundation and other authors who decide to use it.  You\ncan use it too, but we suggest you first think carefully about whether\nthis license or the ordinary General Public License is the better\nstrategy to use in any particular case, based on the explanations below.\n\n  When we speak of free software, we are referring to freedom of use,\nnot price.  Our General Public Licenses are designed to make sure that\nyou have the freedom to distribute copies of free software (and charge\nfor this service if you wish); that you receive source code or can get\nit if you want it; that you can change the software and use pieces of\nit in new free programs; and that you are informed that you can do\nthese things.\n\n  To protect your rights, we need to make restrictions that forbid\ndistributors to deny you these rights or to ask you to surrender these\nrights.  These restrictions translate to certain responsibilities for\nyou if you distribute copies of the library or if you modify it.\n\n  For example, if you distribute copies of the library, whether gratis\nor for a fee, you must give the recipients all the rights that we gave\nyou.  You must make sure that they, too, receive or can get the source\ncode.  If you link other code with the library, you must provide\ncomplete object files to the recipients, so that they can relink them\nwith the library after making changes to the library and recompiling\nit.  And you must show them these terms so they know their rights.\n\n  We protect your rights with a two-step method: (1) we copyright the\nlibrary, and (2) we offer you this license, which gives you legal\npermission to copy, distribute and/or modify the library.\n\n  To protect each distributor, we want to make it very clear that\nthere is no warranty for the free library.  Also, if the library is\nmodified by someone else and passed on, the recipients should know\nthat what they have is not the original version, so that the original\nauthor's reputation will not be affected by problems that might be\nintroduced by others.\n\n  Finally, software patents pose a constant threat to the existence of\nany free program.  We wish to make sure that a company cannot\neffectively restrict the users of a free program by obtaining a\nrestrictive license from a patent holder.  Therefore, we insist that\nany patent license obtained for a version of the library must be\nconsistent with the full freedom of use specified in this license.\n\n  Most GNU software, including some libraries, is covered by the\nordinary GNU General Public License.  This license, the GNU Lesser\nGeneral Public License, applies to certain designated libraries, and\nis quite different from the ordinary General Public License.  We use\nthis license for certain libraries in order to permit linking those\nlibraries into non-free programs.\n\n  When a program is linked with a library, whether statically or using\na shared library, the combination of the two is legally speaking a\ncombined work, a derivative of the original library.  The ordinary\nGeneral Public License therefore permits such linking only if the\nentire combination fits its criteria of freedom.  The Lesser General\nPublic License permits more lax criteria for linking other code with\nthe library.\n\n  We call this license the \"Lesser\" General Public License because it\ndoes Less to protect the user's freedom than the ordinary General\nPublic License.  It also provides other free software developers Less\nof an advantage over competing non-free programs.  These disadvantages\nare the reason we use the ordinary General Public License for many\nlibraries.  However, the Lesser license provides advantages in certain\nspecial circumstances.\n\n  For example, on rare occasions, there may be a special need to\nencourage the widest possible use of a certain library, so that it becomes\na de-facto standard.  To achieve this, non-free programs must be\nallowed to use the library.  A more frequent case is that a free\nlibrary does the same job as widely used non-free libraries.  In this\ncase, there is little to gain by limiting the free library to free\nsoftware only, so we use the Lesser General Public License.\n\n  In other cases, permission to use a particular library in non-free\nprograms enables a greater number of people to use a large body of\nfree software.  For example, permission to use the GNU C Library in\nnon-free programs enables many more people to use the whole GNU\noperating system, as well as its variant, the GNU/Linux operating\nsystem.\n\n  Although the Lesser General Public License is Less protective of the\nusers' freedom, it does ensure that the user of a program that is\nlinked with the Library has the freedom and the wherewithal to run\nthat program using a modified version of the Library.\n\n  The precise terms and conditions for copying, distribution and\nmodification follow.  Pay close attention to the difference between a\n\"work based on the library\" and a \"work that uses the library\".  The\nformer contains code derived from the library, whereas the latter must\nbe combined with the library in order to run.\n\n                  GNU LESSER GENERAL PUBLIC LICENSE\n   TERMS AND CONDITIONS FOR COPYING, DISTRIBUTION AND MODIFICATION\n\n  0. This License Agreement applies to any software library or other\nprogram which contains a notice placed by the copyright holder or\nother authorized party saying it may be distributed under the terms of\nthis Lesser General Public License (also called \"this License\").\nEach licensee is addressed as \"you\".\n\n  A \"library\" means a collection of software functions and/or data\nprepared so as to be conveniently linked with application programs\n(which use some of those functions and data) to form executables.\n\n  The \"Library\", below, refers to any such software library or work\nwhich has been distributed under these terms.  A \"work based on the\nLibrary\" means either the Library or any derivative work under\ncopyright law: that is to say, a work containing the Library or a\nportion of it, either verbatim or with modifications and/or translated\nstraightforwardly into another language.  (Hereinafter, translation is\nincluded without limitation in the term \"modification\".)\n\n  \"Source code\" for a work means the preferred form of the work for\nmaking modifications to it.  For a library, complete source code means\nall the source code for all modules it contains, plus any associated\ninterface definition files, plus the scripts used to control compilation\nand installation of the library.\n\n  Activities other than copying, distribution and modification are not\ncovered by this License; they are outside its scope.  The act of\nrunning a program using the Library is not restricted, and output from\nsuch a program is covered only if its contents constitute a work based\non the Library (independent of the use of the Library in a tool for\nwriting it).  Whether that is true depends on what the Library does\nand what the program that uses the Library does.\n\n  1. You may copy and distribute verbatim copies of the Library's\ncomplete source code as you receive it, in any medium, provided that\nyou conspicuously and appropriately publish on each copy an\nappropriate copyright notice and disclaimer of warranty; keep intact\nall the notices that refer to this License and to the absence of any\nwarranty; and distribute a copy of this License along with the\nLibrary.\n\n  You may charge a fee for the physical act of transferring a copy,\nand you may at your option offer warranty protection in exchange for a\nfee.\n\n  2. You may modify your copy or copies of the Library or any portion\nof it, thus forming a work based on the Library, and copy and\ndistribute such modifications or work under the terms of Section 1\nabove, provided that you also meet all of these conditions:\n\n    a) The modified work must itself be a software library.\n\n    b) You must cause the files modified to carry prominent notices\n    stating that you changed the files and the date of any change.\n\n    c) You must cause the whole of the work to be licensed at no\n    charge to all third parties under the terms of this License.\n\n    d) If a facility in the modified Library refers to a function or a\n    table of data to be supplied by an application program that uses\n    the facility, other than as an argument passed when the facility\n    is invoked, then you must make a good faith effort to ensure that,\n    in the event an application does not supply such function or\n    table, the facility still operates, and performs whatever part of\n    its purpose remains meaningful.\n\n    (For example, a function in a library to compute square roots has\n    a purpose that is entirely well-defined independent of the\n    application.  Therefore, Subsection 2d requires that any\n    application-supplied function or table used by this function must\n    be optional: if the application does not supply it, the square\n    root function must still compute square roots.)\n\nThese requirements apply to the modified work as a whole.  If\nidentifiable sections of that work are not derived from the Library,\nand can be reasonably considered independent and separate works in\nthemselves, then this License, and its terms, do not apply to those\nsections when you distribute them as separate works.  But when you\ndistribute the same sections as part of a whole which is a work based\non the Library, the distribution of the whole must be on the terms of\nthis License, whose permissions for other licensees extend to the\nentire whole, and thus to each and every part regardless of who wrote\nit.\n\nThus, it is not the intent of this section to claim rights or contest\nyour rights to work written entirely by you; rather, the intent is to\nexercise the right to control the distribution of derivative or\ncollective works based on the Library.\n\nIn addition, mere aggregation of another work not based on the Library\nwith the Library (or with a work based on the Library) on a volume of\na storage or distribution medium does not bring the other work under\nthe scope of this License.\n\n  3. You may opt to apply the terms of the ordinary GNU General Public\nLicense instead of this License to a given copy of the Library.  To do\nthis, you must alter all the notices that refer to this License, so\nthat they refer to the ordinary GNU General Public License, version 2,\ninstead of to this License.  (If a newer version than version 2 of the\nordinary GNU General Public License has appeared, then you can specify\nthat version instead if you wish.)  Do not make any other change in\nthese notices.\n\n  Once this change is made in a given copy, it is irreversible for\nthat copy, so the ordinary GNU General Public License applies to all\nsubsequent copies and derivative works made from that copy.\n\n  This option is useful when you wish to copy part of the code of\nthe Library into a program that is not a library.\n\n  4. You may copy and distribute the Library (or a portion or\nderivative of it, under Section 2) in object code or executable form\nunder the terms of Sections 1 and 2 above provided that you accompany\nit with the complete corresponding machine-readable source code, which\nmust be distributed under the terms of Sections 1 and 2 above on a\nmedium customarily used for software interchange.\n\n  If distribution of object code is made by offering access to copy\nfrom a designated place, then offering equivalent access to copy the\nsource code from the same place satisfies the requirement to\ndistribute the source code, even though third parties are not\ncompelled to copy the source along with the object code.\n\n  5. A program that contains no derivative of any portion of the\nLibrary, but is designed to work with the Library by being compiled or\nlinked with it, is called a \"work that uses the Library\".  Such a\nwork, in isolation, is not a derivative work of the Library, and\ntherefore falls outside the scope of this License.\n\n  However, linking a \"work that uses the Library\" with the Library\ncreates an executable that is a derivative of the Library (because it\ncontains portions of the Library), rather than a \"work that uses the\nlibrary\".  The executable is therefore covered by this License.\nSection 6 states terms for distribution of such executables.\n\n  When a \"work that uses the Library\" uses material from a header file\nthat is part of the Library, the object code for the work may be a\nderivative work of the Library even though the source code is not.\nWhether this is true is especially significant if the work can be\nlinked without the Library, or if the work is itself a library.  The\nthreshold for this to be true is not precisely defined by law.\n\n  If such an object file uses only numerical parameters, data\nstructure layouts and accessors, and small macros and small inline\nfunctions (ten lines or less in length), then the use of the object\nfile is unrestricted, regardless of whether it is legally a derivative\nwork.  (Executables containing this object code plus portions of the\nLibrary will still fall under Section 6.)\n\n  Otherwise, if the work is a derivative of the Library, you may\ndistribute the object code for the work under the terms of Section 6.\nAny executables containing that work also fall under Section 6,\nwhether or not they are linked directly with the Library itself.\n\n  6. As an exception to the Sections above, you may also combine or\nlink a \"work that uses the Library\" with the Library to produce a\nwork containing portions of the Library, and distribute that work\nunder terms of your choice, provided that the terms permit\nmodification of the work for the customer's own use and reverse\nengineering for debugging such modifications.\n\n  You must give prominent notice with each copy of the work that the\nLibrary is used in it and that the Library and its use are covered by\nthis License.  You must supply a copy of this License.  If the work\nduring execution displays copyright notices, you must include the\ncopyright notice for the Library among them, as well as a reference\ndirecting the user to the copy of this License.  Also, you must do one\nof these things:\n\n    a) Accompany the work with the complete corresponding\n    machine-readable source code for the Library including whatever\n    changes were used in the work (which must be distributed under\n    Sections 1 and 2 above); and, if the work is an executable linked\n    with the Library, with the complete machine-readable \"work that\n    uses the Library\", as object code and/or source code, so that the\n    user can modify the Library and then relink to produce a modified\n    executable containing the modified Library.  (It is understood\n    that the user who changes the contents of definitions files in the\n    Library will not necessarily be able to recompile the application\n    to use the modified definitions.)\n\n    b) Use a suitable shared library mechanism for linking with the\n    Library.  A suitable mechanism is one that (1) uses at run time a\n    copy of the library already present on the user's computer system,\n    rather than copying library functions into the executable, and (2)\n    will operate properly with a modified version of the library, if\n    the user installs one, as long as the modified version is\n    interface-compatible with the version that the work was made with.\n\n    c) Accompany the work with a written offer, valid for at\n    least three years, to give the same user the materials\n    specified in Subsection 6a, above, for a charge no more\n    than the cost of performing this distribution.\n\n    d) If distribution of the work is made by offering access to copy\n    from a designated place, offer equivalent access to copy the above\n    specified materials from the same place.\n\n    e) Verify that the user has already received a copy of these\n    materials or that you have already sent this user a copy.\n\n  For an executable, the required form of the \"work that uses the\nLibrary\" must include any data and utility programs needed for\nreproducing the executable from it.  However, as a special exception,\nthe materials to be distributed need not include anything that is\nnormally distributed (in either source or binary form) with the major\ncomponents (compiler, kernel, and so on) of the operating system on\nwhich the executable runs, unless that component itself accompanies\nthe executable.\n\n  It may happen that this requirement contradicts the license\nrestrictions of other proprietary libraries that do not normally\naccompany the operating system.  Such a contradiction means you cannot\nuse both them and the Library together in an executable that you\ndistribute.\n\n  7. You may place library facilities that are a work based on the\nLibrary side-by-side in a single library together with other library\nfacilities not covered by this License, and distribute such a combined\nlibrary, provided that the separate distribution of the work based on\nthe Library and of the other library facilities is otherwise\npermitted, and provided that you do these two things:\n\n    a) Accompany the combined library with a copy of the same work\n    based on the Library, uncombined with any other library\n    facilities.  This must be distributed under the terms of the\n    Sections above.\n\n    b) Give prominent notice with the combined library of the fact\n    that part of it is a work based on the Library, and explaining\n    where to find the accompanying uncombined form of the same work.\n\n  8. You may not copy, modify, sublicense, link with, or distribute\nthe Library except as expressly provided under this License.  Any\nattempt otherwise to copy, modify, sublicense, link with, or\ndistribute the Library is void, and will automatically terminate your\nrights under this License.  However, parties who have received copies,\nor rights, from you under this License will not have their licenses\nterminated so long as such parties remain in full compliance.\n\n  9. You are not required to accept this License, since you have not\nsigned it.  However, nothing else grants you permission to modify or\ndistribute the Library or its derivative works.  These actions are\nprohibited by law if you do not accept this License.  Therefore, by\nmodifying or distributing the Library (or any work based on the\nLibrary), you indicate your acceptance of this License to do so, and\nall its terms and conditions for copying, distributing or modifying\nthe Library or works based on it.\n\n  10. Each time you redistribute the Library (or any work based on the\nLibrary), the recipient automatically receives a license from the\noriginal licensor to copy, distribute, link with or modify the Library\nsubject to these terms and conditions.  You may not impose any further\nrestrictions on the recipients' exercise of the rights granted herein.\nYou are not responsible for enforcing compliance by third parties with\nthis License.\n\n  11. If, as a consequence of a court judgment or allegation of patent\ninfringement or for any other reason (not limited to patent issues),\nconditions are imposed on you (whether by court order, agreement or\notherwise) that contradict the conditions of this License, they do not\nexcuse you from the conditions of this License.  If you cannot\ndistribute so as to satisfy simultaneously your obligations under this\nLicense and any other pertinent obligations, then as a consequence you\nmay not distribute the Library at all.  For example, if a patent\nlicense would not permit royalty-free redistribution of the Library by\nall those who receive copies directly or indirectly through you, then\nthe only way you could satisfy both it and this License would be to\nrefrain entirely from distribution of the Library.\n\nIf any portion of this section is held invalid or unenforceable under any\nparticular circumstance, the balance of the section is intended to apply,\nand the section as a whole is intended to apply in other circumstances.\n\nIt is not the purpose of this section to induce you to infringe any\npatents or other property right claims or to contest validity of any\nsuch claims; this section has the sole purpose of protecting the\nintegrity of the free software distribution system which is\nimplemented by public license practices.  Many people have made\ngenerous contributions to the wide range of software distributed\nthrough that system in reliance on consistent application of that\nsystem; it is up to the author/donor to decide if he or she is willing\nto distribute software through any other system and a licensee cannot\nimpose that choice.\n\nThis section is intended to make thoroughly clear what is believed to\nbe a consequence of the rest of this License.\n\n  12. If the distribution and/or use of the Library is restricted in\ncertain countries either by patents or by copyrighted interfaces, the\noriginal copyright holder who places the Library under this License may add\nan explicit geographical distribution limitation excluding those countries,\nso that distribution is permitted only in or among countries not thus\nexcluded.  In such case, this License incorporates the limitation as if\nwritten in the body of this License.\n\n  13. The Free Software Foundation may publish revised and/or new\nversions of the Lesser General Public License from time to time.\nSuch new versions will be similar in spirit to the present version,\nbut may differ in detail to address new problems or concerns.\n\nEach version is given a distinguishing version number.  If the Library\nspecifies a version number of this License which applies to it and\n\"any later version\", you have the option of following the terms and\nconditions either of that version or of any later version published by\nthe Free Software Foundation.  If the Library does not specify a\nlicense version number, you may choose any version ever published by\nthe Free Software Foundation.\n\n  14. If you wish to incorporate parts of the Library into other free\nprograms whose distribution conditions are incompatible with these,\nwrite to the author to ask for permission.  For software which is\ncopyrighted by the Free Software Foundation, write to the Free\nSoftware Foundation; we sometimes make exceptions for this.  Our\ndecision will be guided by the two goals of preserving the free status\nof all derivatives of our free software and of promoting the sharing\nand reuse of software generally.\n\n                            NO WARRANTY\n\n  15. BECAUSE THE LIBRARY IS LICENSED FREE OF CHARGE, THERE IS NO\nWARRANTY FOR THE LIBRARY, TO THE EXTENT PERMITTED BY APPLICABLE LAW.\nEXCEPT WHEN OTHERWISE STATED IN WRITING THE COPYRIGHT HOLDERS AND/OR\nOTHER PARTIES PROVIDE THE LIBRARY \"AS IS\" WITHOUT WARRANTY OF ANY\nKIND, EITHER EXPRESSED OR IMPLIED, INCLUDING, BUT NOT LIMITED TO, THE\nIMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR\nPURPOSE.  THE ENTIRE RISK AS TO THE QUALITY AND PERFORMANCE OF THE\nLIBRARY IS WITH YOU.  SHOULD THE LIBRARY PROVE DEFECTIVE, YOU ASSUME\nTHE COST OF ALL NECESSARY SERVICING, REPAIR OR CORRECTION.\n\n  16. IN NO EVENT UNLESS REQUIRED BY APPLICABLE LAW OR AGREED TO IN\nWRITING WILL ANY COPYRIGHT HOLDER, OR ANY OTHER PARTY WHO MAY MODIFY\nAND/OR REDISTRIBUTE THE LIBRARY AS PERMITTED ABOVE, BE LIABLE TO YOU\nFOR DAMAGES, INCLUDING ANY GENERAL, SPECIAL, INCIDENTAL OR\nCONSEQUENTIAL DAMAGES ARISING OUT OF THE USE OR INABILITY TO USE THE\nLIBRARY (INCLUDING BUT NOT LIMITED TO LOSS OF DATA OR DATA BEING\nRENDERED INACCURATE OR LOSSES SUSTAINED BY YOU OR THIRD PARTIES OR A\nFAILURE OF THE LIBRARY TO OPERATE WITH ANY OTHER SOFTWARE), EVEN IF\nSUCH HOLDER OR OTHER PARTY HAS BEEN ADVISED OF THE POSSIBILITY OF SUCH\nDAMAGES.\n\n                     END OF TERMS AND CONDITIONS\n\n           How to Apply These Terms to Your New Libraries\n\n  If you develop a new library, and you want it to be of the greatest\npossible use to the public, we recommend making it free software that\neveryone can redistribute and change.  You can do so by permitting\nredistribution under these terms (or, alternatively, under the terms of the\nordinary General Public License).\n\n  To apply these terms, attach the following notices to the library.  It is\nsafest to attach them to the start of each source file to most effectively\nconvey the exclusion of warranty; and each file should have at least the\n\"copyright\" line and a pointer to where the full notice is found.\n\n    <one line to give the library's name and a brief idea of what it does.>\n    Copyright (C) <year>  <name of author>\n\n    This library is free software; you can redistribute it and/or\n    modify it under the terms of the GNU Lesser General Public\n    License as published by the Free Software Foundation; either\n    version 2.1 of the License, or (at your option) any later version.\n\n    This library is distributed in the hope that it will be useful,\n    but WITHOUT ANY WARRANTY; without even the implied warranty of\n    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU\n    Lesser General Public License for more details.\n\n    You should have received a copy of the GNU Lesser General Public\n    License along with this library; if not, write to the Free Software\n    Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA  02110-1301\n    USA\n\nAlso add information on how to contact you by electronic and paper mail.\n\nYou should also get your employer (if you work as a programmer) or your\nschool, if any, to sign a \"copyright disclaimer\" for the library, if\nnecessary.  Here is a sample; alter the names:\n\n  Yoyodyne, Inc., hereby disclaims all copyright interest in the\n  library `Frob' (a library for tweaking knobs) written by James Random\n  Hacker.\n\n  <signature of Ty Coon>, 1 April 1990\n  Ty Coon, President of Vice\n\nThat's all there is to it!\n",
 "ofl": "Fonts: the Text tool's extra fonts (each with its copyright in its own entry above), Poppins (Copyright 2020 The Poppins Project Authors), Liberation (Digitized data copyright © 2010 Google Corporation; Copyright © 2012 Red Hat, Inc.), IBM Plex (Copyright © 2017 IBM Corp.; Plex Sans Condensed Copyright © 2019 IBM Corp.), Barlow (Copyright 2017 The Barlow Project Authors), Chakra Petch (Copyright 2018 The Chakra Petch Project Authors).\n\nSIL OPEN FONT LICENSE\n\nVersion 1.1 - 26 February 2007\n\nPREAMBLE\n\nThe goals of the Open Font License (OFL) are to stimulate worldwide development of collaborative font projects, to support the font creation efforts of academic and linguistic communities, and to provide a free and open framework in which fonts may be shared and improved in partnership with others.\n\nThe OFL allows the licensed fonts to be used, studied, modified and redistributed freely as long as they are not sold by themselves. The fonts, including any derivative works, can be bundled, embedded, redistributed and/or sold with any software provided that any reserved names are not used by derivative works. The fonts and derivatives, however, cannot be released under any other type of license. The requirement for fonts to remain under this license does not apply to any document created using the fonts or their derivatives.\n\nDEFINITIONS\n\n\"Font Software\" refers to the set of files released by the Copyright Holder(s) under this license and clearly marked as such. This may include source files, build scripts and documentation.\n\n\"Reserved Font Name\" refers to any names specified as such after the copyright statement(s).\n\n\"Original Version\" refers to the collection of Font Software components as distributed by the Copyright Holder(s).\n\n\"Modified Version\" refers to any derivative made by adding to, deleting, or substituting — in part or in whole — any of the components of the Original Version, by changing formats or by porting the Font Software to a new environment.\n\n\"Author\" refers to any designer, engineer, programmer, technical writer or other person who contributed to the Font Software.\n\nPERMISSION & CONDITIONS\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of the Font Software, to use, study, copy, merge, embed, modify, redistribute, and sell modified and unmodified copies of the Font Software, subject to the following conditions:\n\n1) Neither the Font Software nor any of its individual components, in Original or Modified Versions, may be sold by itself.\n\n2) Original or Modified Versions of the Font Software may be bundled, redistributed and/or sold with any software, provided that each copy contains the above copyright notice and this license. These can be included either as stand-alone text files, human-readable headers or in the appropriate machine-readable metadata fields within text or binary files as long as those fields can be easily viewed by the user.\n\n3) No Modified Version of the Font Software may use the Reserved Font Name(s) unless explicit written permission is granted by the corresponding Copyright Holder. This restriction only applies to the primary font name as presented to the users.\n\n4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font Software shall not be used to promote, endorse or advertise any Modified Version, except to acknowledge the contribution(s) of the Copyright Holder(s) and the Author(s) or with their explicit written permission.\n\n5) The Font Software, modified or unmodified, in part or in whole, must be distributed entirely under this license, and must not be distributed under any other license. The requirement for fonts to remain under this license does not apply to any document created using the Font Software.\n\nTERMINATION\n\nThis license becomes null and void if any of the above conditions are not met.\n\nDISCLAIMER\n\nTHE FONT SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM OTHER DEALINGS IN THE FONT SOFTWARE.\n"
};

// jumpstart-3d: Manifold (the mesh-boolean engine) and Clipper2 (inside its WebAssembly file). Added here, not into the author's lists above, so a merge of his file stays clean.
CREDITS.push({
  name: "Manifold (manifold-3d)",
  ver: "3.5.4",
  use: "Joins and cuts that involve an imported mesh.",
  copy: "Copyright 2021 The Manifold Authors",
  lic: "Apache-2.0",
  text: "apache-manifold",
  url: "https://github.com/elalish/manifold",
}, {
  name: "Clipper2 (inside Manifold)",
  ver: "",
  use: "The 2D polygon operations inside Manifold; JumpStart 3D does not call them.",
  copy: "Copyright (c) Angus Johnson",
  lic: "Boost Software License 1.0",
  text: "bsl-clipper2",
  url: "https://github.com/AngusJohnson/Clipper2",
});
LICENSE_TEXTS["apache-manifold"] = "Manifold (manifold-3d 3.5.4), Copyright 2021 The Manifold Authors. https://github.com/elalish/manifold\nThe Apache License text below is the package's own LICENSE file.\n\n\n                                 Apache License\n                           Version 2.0, January 2004\n                        http://www.apache.org/licenses/\n\n   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION\n\n   1. Definitions.\n\n      \"License\" shall mean the terms and conditions for use, reproduction,\n      and distribution as defined by Sections 1 through 9 of this document.\n\n      \"Licensor\" shall mean the copyright owner or entity authorized by\n      the copyright owner that is granting the License.\n\n      \"Legal Entity\" shall mean the union of the acting entity and all\n      other entities that control, are controlled by, or are under common\n      control with that entity. For the purposes of this definition,\n      \"control\" means (i) the power, direct or indirect, to cause the\n      direction or management of such entity, whether by contract or\n      otherwise, or (ii) ownership of fifty percent (50%) or more of the\n      outstanding shares, or (iii) beneficial ownership of such entity.\n\n      \"You\" (or \"Your\") shall mean an individual or Legal Entity\n      exercising permissions granted by this License.\n\n      \"Source\" form shall mean the preferred form for making modifications,\n      including but not limited to software source code, documentation\n      source, and configuration files.\n\n      \"Object\" form shall mean any form resulting from mechanical\n      transformation or translation of a Source form, including but\n      not limited to compiled object code, generated documentation,\n      and conversions to other media types.\n\n      \"Work\" shall mean the work of authorship, whether in Source or\n      Object form, made available under the License, as indicated by a\n      copyright notice that is included in or attached to the work\n      (an example is provided in the Appendix below).\n\n      \"Derivative Works\" shall mean any work, whether in Source or Object\n      form, that is based on (or derived from) the Work and for which the\n      editorial revisions, annotations, elaborations, or other modifications\n      represent, as a whole, an original work of authorship. For the purposes\n      of this License, Derivative Works shall not include works that remain\n      separable from, or merely link (or bind by name) to the interfaces of,\n      the Work and Derivative Works thereof.\n\n      \"Contribution\" shall mean any work of authorship, including\n      the original version of the Work and any modifications or additions\n      to that Work or Derivative Works thereof, that is intentionally\n      submitted to Licensor for inclusion in the Work by the copyright owner\n      or by an individual or Legal Entity authorized to submit on behalf of\n      the copyright owner. For the purposes of this definition, \"submitted\"\n      means any form of electronic, verbal, or written communication sent\n      to the Licensor or its representatives, including but not limited to\n      communication on electronic mailing lists, source code control systems,\n      and issue tracking systems that are managed by, or on behalf of, the\n      Licensor for the purpose of discussing and improving the Work, but\n      excluding communication that is conspicuously marked or otherwise\n      designated in writing by the copyright owner as \"Not a Contribution.\"\n\n      \"Contributor\" shall mean Licensor and any individual or Legal Entity\n      on behalf of whom a Contribution has been received by Licensor and\n      subsequently incorporated within the Work.\n\n   2. Grant of Copyright License. Subject to the terms and conditions of\n      this License, each Contributor hereby grants to You a perpetual,\n      worldwide, non-exclusive, no-charge, royalty-free, irrevocable\n      copyright license to reproduce, prepare Derivative Works of,\n      publicly display, publicly perform, sublicense, and distribute the\n      Work and such Derivative Works in Source or Object form.\n\n   3. Grant of Patent License. Subject to the terms and conditions of\n      this License, each Contributor hereby grants to You a perpetual,\n      worldwide, non-exclusive, no-charge, royalty-free, irrevocable\n      (except as stated in this section) patent license to make, have made,\n      use, offer to sell, sell, import, and otherwise transfer the Work,\n      where such license applies only to those patent claims licensable\n      by such Contributor that are necessarily infringed by their\n      Contribution(s) alone or by combination of their Contribution(s)\n      with the Work to which such Contribution(s) was submitted. If You\n      institute patent litigation against any entity (including a\n      cross-claim or counterclaim in a lawsuit) alleging that the Work\n      or a Contribution incorporated within the Work constitutes direct\n      or contributory patent infringement, then any patent licenses\n      granted to You under this License for that Work shall terminate\n      as of the date such litigation is filed.\n\n   4. Redistribution. You may reproduce and distribute copies of the\n      Work or Derivative Works thereof in any medium, with or without\n      modifications, and in Source or Object form, provided that You\n      meet the following conditions:\n\n      (a) You must give any other recipients of the Work or\n          Derivative Works a copy of this License; and\n\n      (b) You must cause any modified files to carry prominent notices\n          stating that You changed the files; and\n\n      (c) You must retain, in the Source form of any Derivative Works\n          that You distribute, all copyright, patent, trademark, and\n          attribution notices from the Source form of the Work,\n          excluding those notices that do not pertain to any part of\n          the Derivative Works; and\n\n      (d) If the Work includes a \"NOTICE\" text file as part of its\n          distribution, then any Derivative Works that You distribute must\n          include a readable copy of the attribution notices contained\n          within such NOTICE file, excluding those notices that do not\n          pertain to any part of the Derivative Works, in at least one\n          of the following places: within a NOTICE text file distributed\n          as part of the Derivative Works; within the Source form or\n          documentation, if provided along with the Derivative Works; or,\n          within a display generated by the Derivative Works, if and\n          wherever such third-party notices normally appear. The contents\n          of the NOTICE file are for informational purposes only and\n          do not modify the License. You may add Your own attribution\n          notices within Derivative Works that You distribute, alongside\n          or as an addendum to the NOTICE text from the Work, provided\n          that such additional attribution notices cannot be construed\n          as modifying the License.\n\n      You may add Your own copyright statement to Your modifications and\n      may provide additional or different license terms and conditions\n      for use, reproduction, or distribution of Your modifications, or\n      for any such Derivative Works as a whole, provided Your use,\n      reproduction, and distribution of the Work otherwise complies with\n      the conditions stated in this License.\n\n   5. Submission of Contributions. Unless You explicitly state otherwise,\n      any Contribution intentionally submitted for inclusion in the Work\n      by You to the Licensor shall be under the terms and conditions of\n      this License, without any additional terms or conditions.\n      Notwithstanding the above, nothing herein shall supersede or modify\n      the terms of any separate license agreement you may have executed\n      with Licensor regarding such Contributions.\n\n   6. Trademarks. This License does not grant permission to use the trade\n      names, trademarks, service marks, or product names of the Licensor,\n      except as required for reasonable and customary use in describing the\n      origin of the Work and reproducing the content of the NOTICE file.\n\n   7. Disclaimer of Warranty. Unless required by applicable law or\n      agreed to in writing, Licensor provides the Work (and each\n      Contributor provides its Contributions) on an \"AS IS\" BASIS,\n      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or\n      implied, including, without limitation, any warranties or conditions\n      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A\n      PARTICULAR PURPOSE. You are solely responsible for determining the\n      appropriateness of using or redistributing the Work and assume any\n      risks associated with Your exercise of permissions under this License.\n\n   8. Limitation of Liability. In no event and under no legal theory,\n      whether in tort (including negligence), contract, or otherwise,\n      unless required by applicable law (such as deliberate and grossly\n      negligent acts) or agreed to in writing, shall any Contributor be\n      liable to You for damages, including any direct, indirect, special,\n      incidental, or consequential damages of any character arising as a\n      result of this License or out of the use or inability to use the\n      Work (including but not limited to damages for loss of goodwill,\n      work stoppage, computer failure or malfunction, or any and all\n      other commercial damages or losses), even if such Contributor\n      has been advised of the possibility of such damages.\n\n   9. Accepting Warranty or Additional Liability. While redistributing\n      the Work or Derivative Works thereof, You may choose to offer,\n      and charge a fee for, acceptance of support, warranty, indemnity,\n      or other liability obligations and/or rights consistent with this\n      License. However, in accepting such obligations, You may act only\n      on Your own behalf and on Your sole responsibility, not on behalf\n      of any other Contributor, and only if You agree to indemnify,\n      defend, and hold each Contributor harmless for any liability\n      incurred by, or claims asserted against, such Contributor by reason\n      of your accepting any such warranty or additional liability.\n\n   END OF TERMS AND CONDITIONS\n\n   APPENDIX: How to apply the Apache License to your work.\n\n      To apply the Apache License to your work, attach the following\n      boilerplate notice, with the fields enclosed by brackets \"[]\"\n      replaced with your own identifying information. (Don't include\n      the brackets!)  The text should be enclosed in the appropriate\n      comment syntax for the file format. We also recommend that a\n      file or class name and description of purpose be included on the\n      same \"printed page\" as the copyright notice for easier\n      identification within third-party archives.\n\n   Copyright [yyyy] [name of copyright owner]\n\n   Licensed under the Apache License, Version 2.0 (the \"License\");\n   you may not use this file except in compliance with the License.\n   You may obtain a copy of the License at\n\n       http://www.apache.org/licenses/LICENSE-2.0\n\n   Unless required by applicable law or agreed to in writing, software\n   distributed under the License is distributed on an \"AS IS\" BASIS,\n   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.\n   See the License for the specific language governing permissions and\n   limitations under the License.\n";
LICENSE_TEXTS["bsl-clipper2"] = "Clipper2 (inside the Manifold WebAssembly file), Copyright (c) Angus Johnson\nhttps://github.com/AngusJohnson/Clipper2\n\nBoost Software License - Version 1.0 - August 17th, 2003\n\nPermission is hereby granted, free of charge, to any person or organization\nobtaining a copy of the software and accompanying documentation covered by\nthis license (the \"Software\") to use, reproduce, display, distribute,\nexecute, and transmit the Software, and to prepare derivative works of the\nSoftware, and to permit third-parties to whom the Software is furnished to\ndo so, all subject to the following:\n\nThe copyright notices in the Software and this entire statement, including\nthe above license grant, this restriction and the following disclaimer,\nmust be included in all copies of the Software, in whole or in part, and\nall derivative works of the Software, unless such copies or derivative\nworks are solely in the form of machine-executable object code generated by\na source language processor.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE, TITLE AND NON-INFRINGEMENT. IN NO EVENT\nSHALL THE COPYRIGHT HOLDERS OR ANYONE DISTRIBUTING THE SOFTWARE BE LIABLE\nFOR ANY DAMAGES OR OTHER LIABILITY, WHETHER IN CONTRACT, TORT OR OTHERWISE,\nARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER\nDEALINGS IN THE SOFTWARE.\n";
