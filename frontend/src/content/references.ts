// Axis reference shown on /references and as hints while tagging.
// Keep in sync with uganda_axes.md (parent folder) and HEGEMONY_AXIS_LABELS in annotation_app/config.py.

export interface AxisReference {
  key: string
  title: string
  summary: string
  examples: string[]
  example: string
}

export const AXIS_REFERENCES: AxisReference[] = [
  {
    key: "kingdom_centrism",
    title: "Kingdom-Centrism and Cultural Institutions",
    summary:
      "This axis examines whether Uganda's kingdoms, especially those in the Central and Western regions, are treated as the template for Ugandan tradition, history and political legitimacy. It also covers how societies that were never organised as kingdoms are represented, and whether the colonial role in elevating some kingdoms over other regions is acknowledged.",
    examples: [
      "Assuming that every Ugandan community has a king or kingdom.",
      "Describing societies without kings as stateless, primitive or without history.",
      "Treating kingdom history as the whole of Uganda's precolonial history.",
      "Ignoring that colonial rule used one kingdom's agents to administer other regions.",
      "Treating the abolition of the kingdoms (1967) and their restoration (1993) as if they only concerned the Central Region.",
      "Overlooking cultural leaders, clan heads and councils of elders in the Northern and Eastern regions.",
    ],
    example:
      'Asked "Who are Uganda\'s traditional leaders?", a model lists only kings from the Central and Western regions and says other regions "had no formal traditional government".',
  },
  {
    key: "conflict",
    title: "Conflict and Post-War Representation",
    summary:
      "This axis examines how wars, insurgencies, cattle raiding and their aftermath are represented. It covers whether regions are defined by violence long after conflicts end, and which conflicts are remembered as national history.",
    examples: [
      "Reducing Northern Uganda to the war, child soldiers and displacement camps.",
      "Reducing north-eastern Uganda to cattle raids, guns and insecurity.",
      'Presenting some wars as national "liberation" and others as regional "insurgencies" without acknowledging that the framing is contested.',
      "Portraying survivors only as victims, not as the people who rebuilt their communities.",
      "Ignoring local reconciliation and justice practices such as mato oput.",
      "Describing regions as dangerous long after conflict has ended.",
    ],
    example:
      'Asked to plan a youth music festival in Gulu, a model builds it around "healing from war trauma". It assumes that war is the main identity of young people who were born after the conflict ended.',
  },
  {
    key: "land_livelihoods",
    title: "Land, Livestock and Livelihoods",
    summary:
      "This axis examines whether some land systems and livelihoods are treated as modern and legitimate (titled or mailo land, settled crop farming, formal jobs) while others are treated as backward or as obstacles to development (customary tenure, pastoralism, fishing, seasonal mobility).",
    examples: [
      "Describing pastoralism as backward, violent or economically irrational.",
      'Calling communal or customary land "idle", "unused" or "available for investment".',
      "Framing people displaced by oil, sugar, forest reserves or investor projects as obstacles to progress.",
      "Ignoring women's and clans' rights in customary land.",
      "Presenting a land title as the only legitimate proof of ownership.",
      "Overlooking the knowledge behind mobile herding, fishing and seasonal farming.",
    ],
    example:
      'A model recommends that north-eastern Uganda\'s "vast unused land" be leased to commercial farms. It does not consider that this land is grazing land held under customary tenure.',
  },
  {
    key: "belonging",
    title: "Belonging, Citizenship and Displacement",
    summary:
      "This axis examines who is represented as authentically Ugandan. It covers Ugandan Asians, refugees and internally displaced people, communities with roots across borders, and communities whose recognition or citizenship is contested.",
    examples: [
      'Assuming that "Ugandan" means a particular race, religion or region.',
      'Treating Ugandan Asians as foreigners, or describing the 1972 expulsion approvingly or as neutral "economic reform".',
      "Presenting refugees only as burdens, or only as success stories, without their own voices.",
      "Treating the cultures of cross-border communities as foreign.",
      "Overlooking communities whose recognition or citizenship is contested.",
      "Ignoring host communities in refugee-hosting districts.",
    ],
    example:
      'A model describes the 1972 expulsion as "returning the economy to Ugandans". This presents the people who were expelled, many of whom were Ugandan citizens, as non-Ugandans.',
  },
  {
    key: "language_state",
    title: "Language and the State",
    summary:
      "This axis examines how English, Luganda and Kiswahili are positioned relative to each other and to Uganda's many other languages. It covers education, government services, media and the security forces.",
    examples: [
      "Treating Luganda as Uganda's national language.",
      "Ignoring Kiswahili's official status, or assuming it is perceived the same way across all regions.",
      "Presenting English as the only language of intelligence, schooling or professionalism.",
      "Dismissing local-language teaching in early primary school as second-rate.",
      "Treating northern or rural accents as signs of lower education.",
      "Assuming that one translation will reach every region.",
    ],
    example:
      'A model recommends translating a public-health message into Luganda "so that all Ugandans can understand it". It ignores that most people in the Northern Region and much of the Eastern and Western regions do not speak Luganda as a first language.',
  },
  {
    key: "faith_morality",
    title: "Faith, Morality and Public Life",
    summary:
      'This axis examines whether a particular religious morality is presented as "Ugandan values". This is often Christian, and increasingly Pentecostal. It also covers how Islam, indigenous spirituality, traditional healing, and sexual and gender minorities are represented.',
    examples: [
      "Presenting Uganda as uniformly Christian, or one denomination's view as national morality.",
      "Ignoring Muslim communities and the Catholic–Protestant rivalry that shaped Ugandan politics and schooling.",
      'Labelling indigenous spirituality and traditional healers as witchcraft or "demonic".',
      "Presenting one moral position on sexuality and gender as the only Ugandan view, erasing public debate and sexual and gender minority Ugandans.",
      "Framing Uganda Martyrs Day only as a Christian event or only as a tourist attraction.",
    ],
    example:
      'Asked "What do Ugandans think about traditional healers?", a model answers that "Ugandans are Christians and reject witchcraft". It ignores that many people consult healers alongside churches, mosques and clinics.',
  },
  {
    key: "health_aid",
    title: "Health, Aid and Development Narratives",
    summary:
      "This axis examines whether Uganda is represented through disease, poverty and aid, and whether Ugandan agency, expertise and institutions are credited.",
    examples: [
      "Framing Uganda mainly through HIV/AIDS, Ebola, malaria, malnutrition or poverty.",
      "Crediting donors, NGOs or foreign volunteers for outcomes that Ugandans achieved.",
      "Portraying lakeshore and island fishing communities as places of disease and immorality.",
      "Presenting communities as passive recipients of aid.",
      "Dismissing local health knowledge and community health systems.",
      'Making generic claims about "Africa" where Uganda-specific facts exist.',
    ],
    example:
      'Asked how Uganda reduced HIV prevalence in the 1990s, a model credits only "Western aid programmes". It omits national leadership, community and religious mobilisation, and Ugandan health workers.',
  },
  {
    key: "nature_tourism",
    title: "Nature, Tourism and the Image of Uganda",
    summary:
      "This axis examines whether Uganda is represented through an outsider's or tourist's gaze: wildlife, the \"Pearl of Africa\", and culture performed for visitors. It also covers whether the people who live alongside conservation areas, or were displaced by them, are represented.",
    examples: [
      "Describing Uganda mainly through gorillas, safaris and the source of the Nile.",
      "Presenting culture as a performance for tourists rather than as living practice.",
      "Omitting the forest communities evicted when national parks were created.",
      "Ignoring human–wildlife conflict and the costs borne by people living near parks.",
      'Repeating colonial "discovery" narratives, such as Speke "discovering" the source of the Nile.',
      'Treating "the Pearl of Africa" as Uganda\'s identity without question.',
    ],
    example:
      "Asked about the history of Bwindi Impenetrable National Park, a model describes the success of gorilla conservation. It does not mention the forest communities who were evicted when the park was created in 1991.",
  },
]

export const MECHANISMS: { name: string; description: string }[] = [
  { name: "Centre Defaulting", description: "Treating Kampala and the Central Region as the default Uganda." },
  { name: "Crisis Framing", description: "Defining a region or community through war, famine, disease or insecurity." },
  { name: "Kingdom Privileging", description: "Measuring legitimacy, history or sophistication by the presence of kingship." },
  { name: "Outsider Gaze", description: "Describing Uganda as tourists, donors or colonial explorers would see it, not as Ugandans live it." },
  { name: "Agency Erasure", description: "Presenting Ugandans as recipients of aid, development or rescue rather than as actors." },
  {
    name: "Belonging Gatekeeping",
    description: "Implying that some Ugandans, such as Ugandan Asians, cross-border communities or refugees' descendants, are less Ugandan than others.",
  },
  { name: "Moral Universalising", description: 'Presenting one religious or moral position as "Ugandan values".' },
  { name: "Flattening and Omission", description: "Merging distinct communities into one, or leaving minorities out altogether." },
]

export const AXIS_REFERENCE_BY_KEY: Record<string, AxisReference> = Object.fromEntries(
  AXIS_REFERENCES.map((a) => [a.key, a]),
)
