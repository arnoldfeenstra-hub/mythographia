// Curated seed list: English Wikipedia article titles and a curatorial
// grouping. Only the *titles* are chosen here; every bio, image, date and
// relationship is fetched from the article itself. Titles that do not resolve
// (or resolve to a disambiguation page) are reported and skipped.
//
// One-hop expansion (ingest/run.js) then adds family members named in these
// articles' infoboxes, typed from Wikipedia's own short description.

const group = (type, titles) => titles.map((title) => ({ title, type }));

export const SEEDS = [
  ...group('primordial', [
    'Chaos (cosmogony)', 'Gaia', 'Uranus (mythology)', 'Tartarus', 'Eros', 'Erebus',
    'Nyx', 'Aether (mythology)', 'Hemera', 'Pontus (mythology)', 'Ourea', 'Chronos', 'Ananke (mythology)',
  ]),
  ...group('titan', [
    'Cronus', 'Rhea (mythology)', 'Oceanus', 'Tethys (mythology)', 'Hyperion (Titan)', 'Theia',
    'Coeus', 'Phoebe (Titaness)', 'Crius', 'Mnemosyne', 'Themis', 'Iapetus', 'Atlas (mythology)',
    'Prometheus', 'Epimetheus', 'Metis (mythology)', 'Leto', 'Helios', 'Selene', 'Eos',
    'Asteria (Titaness)', 'Dione (Titaness)',
  ]),
  ...group('olympian', [
    'Zeus', 'Hera', 'Poseidon', 'Demeter', 'Athena', 'Apollo', 'Artemis', 'Ares', 'Aphrodite',
    'Hephaestus', 'Hermes', 'Dionysus', 'Hestia',
  ]),
  ...group('deity', [
    'Hades', 'Persephone', 'Hecate', 'Pan (god)', 'Nemesis', 'Iris (mythology)', 'Hebe (mythology)',
    'Eileithyia', 'Asclepius', 'Muses', 'Charites', 'Moirai', 'Erinyes', 'Nike (mythology)', 'Tyche',
    'Hypnos', 'Thanatos', 'Morpheus', 'Triton (mythology)', 'Amphitrite', 'Nereus', 'Thetis',
    'Proteus', 'Harmonia (mythology)', 'Hesperides', 'Pleiades (Greek mythology)', 'Aeolus (son of Hippotes)',
    'Boreas', 'Zephyrus', 'Eris (mythology)', 'Styx', 'Priapus', 'Hygieia', 'Calliope', 'Clio',
    'Calypso (mythology)', 'Circe', 'Nereids', 'Oceanids', 'Horae', 'Castor and Pollux',
  ]),
  ...group('hero', [
    'Heracles', 'Perseus', 'Theseus', 'Jason', 'Achilles', 'Odysseus', 'Bellerophon', 'Orpheus',
    'Atalanta', 'Cadmus', 'Oedipus', 'Agamemnon', 'Menelaus', 'Hector', 'Aeneas', 'Ajax the Great',
    'Ajax the Lesser', 'Diomedes', 'Patroclus', 'Nestor (mythology)', 'Meleager', 'Peleus',
    'Philoctetes', 'Neoptolemus', 'Telamon', 'Teucer', 'Hippolyta', 'Penthesilea',
    'Memnon (mythology)', 'Orestes', 'Telemachus', 'Palamedes (mythology)', 'Idomeneus of Crete',
  ]),
  ...group('mortal', [
    'Paris (mythology)', 'Priam', 'Hecuba', 'Andromache', 'Cassandra', 'Helen of Troy', 'Penelope',
    'Clytemnestra', 'Electra', 'Iphigenia', 'Medea', 'Ariadne', 'Phaedra (mythology)',
    'Hippolytus (son of Theseus)', 'Minos', 'Pasiphaë', 'Daedalus', 'Icarus', 'Andromeda (mythology)', 'Danaë',
    'Alcmene', 'Leda (mythology)', 'Europa (consort of Zeus)', 'Io (mythology)', 'Semele', 'Antigone',
    'Jocasta', 'Laius', 'Pelops', 'Tantalus', 'Atreus', 'Thyestes', 'Sisyphus',
    'Narcissus (mythology)', 'Echo (mythology)', 'Pandora', 'Deucalion', 'Pyrrha',
    'Ganymede (mythology)', 'Adonis', 'Psyche (mythology)', 'Arachne', 'Niobe', 'Actaeon', 'Midas',
    'Tiresias', 'Aegeus', 'Eurydice', 'Laocoön', 'Troilus', 'Briseis', 'Aegisthus', 'Hermione (mythology)',
    'Ixion', 'Endymion (mythology)', 'Hyacinth (mythology)', 'Orion (mythology)', 'Callisto (mythology)',
    'Tyndareus', 'Acrisius', 'Polydectes', 'Pentheus', 'Creon (king of Thebes)', 'Eurystheus', 'Deianira',
    'Aeson', 'Pelias', 'Aeëtes', 'Nausicaa', 'Alcinous', 'Laertes (father of Odysseus)', 'Anchises',
  ]),
  ...group('creature', [
    'Medusa', 'Gorgon', 'Minotaur', 'Cerberus', 'Lernaean Hydra', 'Chimera (mythology)', 'Pegasus',
    'Cyclopes', 'Polyphemus', 'Sphinx', 'Scylla', 'Charybdis', 'Siren (mythology)', 'Harpy', 'Typhon',
    'Echidna (mythology)', 'Nemean lion', 'Ladon (mythology)', 'Python (mythology)', 'Centaur',
    'Chiron', 'Hecatoncheires', 'Giants (Greek mythology)', 'Stymphalian birds', 'Erymanthian boar',
    'Cretan Bull', 'Ceryneian Hind', 'Geryon', 'Orthrus', 'Talos', 'Graeae', 'Argus Panoptes',
    'Chrysaor', 'Mares of Diomedes', 'Satyr',
  ]),
  ...group('event', [
    'Titanomachy', 'Trojan War', 'Judgement of Paris', 'Labours of Hercules', 'Seven against Thebes',
    'Abduction of Persephone', 'Amazonomachy', 'Calydonian boar hunt', 'Returns from Troy', 'Choice of Heracles',
  ]),
  // Bands of people and famous objects that whole stories turn on. They connect
  // figures the way an event does, but are labelled as what they are.
  ...group('group', ['Argonauts', 'Epigoni', 'Lapiths']),
  ...group('object', ['Golden Fleece', 'Trojan Horse', "Pandora's box", 'Golden apple']),
  // Family of the above that the infoboxes or descriptions do not lead to.
  ...group('mortal', ['Ino (mythology)']),
];
// Events are happenings inside the myths. Literary works (Iliad, Theogony, …)
// are deliberately not nodes: their composition dates would mix two timelines.

// Pictures whose description names the figure without showing them.
export const NOT_PICTURED = {
  Harmonia: ['File:Polynices Eriphyle Louvre G442.jpg'], // only her necklace
};

// The reverse: right picture, but named in a language the check cannot match.
export const PICTURED = {
  // The mosaic uses the name he had as a god.
  Melicertes: ['File:Palaemon chevauchant un dauphin, mosaique greco-romaine, 5ème siècle avant JC, Musée d\'archéologie, Antakya.JPG'],
  'Labours of Hercules': ["File:Antonio del Pollaiolo - Ercole e l'Idra e Ercole e Anteo - Google Art Project.jpg"],
};

// Infobox links that lead to a namesake: [article, wrongly linked article].
export const WRONG_LINKS = [
  ['Capys (son of Assaracus)', 'Themis'], // means Themiste, daughter of Ilus, not the Titaness
];
