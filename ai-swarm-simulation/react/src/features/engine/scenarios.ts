import type { ExtractedEntity, ExtractedRelation } from './types';

/** A bundled entity: an extracted entity plus the material its agent speaks from. */
export interface ScenarioEntity extends ExtractedEntity {
    readonly role: string;
    readonly voice: string;
    readonly goals: readonly string[];
    readonly talkingPoints: readonly string[];
}

export interface Scenario {
    readonly id: string;
    readonly title: string;
    readonly tagline: string;
    readonly question: string;
    readonly seed: string;
    readonly entities: readonly ScenarioEntity[];
    readonly relations: readonly ExtractedRelation[];
}

/* All names, places and organisations below are fictional. */

const HARBOR_CHARGE: Scenario = {
    id: 'harbor-charge',
    title: 'The Harbor congestion charge',
    tagline: 'A port city votes on pricing its downtown streets.',
    question: 'Will the Harbor City council pass the downtown congestion charge in the autumn vote?',
    seed: `Harbor City's mayor, Dana Okafor, unveiled a plan on Monday to charge private cars 9 credits a day to enter the downtown Quay District from next spring. The proposal, drafted with the Harbor Transit Authority, would fund two new tram lines and a night bus network. Council president Marcus Lindqvist said the vote would take place in October and that "nothing is decided".

The Quay Merchants Association, led by restaurateur Priya Raman, warned that the charge would empty the waterfront on weekday evenings and asked for an exemption after 6 pm. The Harbor Taxi Union announced a one-day strike for Friday. Pedal Harbor, a cycling coalition founded by engineer Tomas Eriksen, called the plan "a decade late" and published a petition that gathered 14,000 signatures in three days.

An independent study by Harbor University's Urban Mobility Lab, directed by Professor Lena Adeyemi, estimated the charge would cut peak traffic by 18 percent and raise 42 million credits a year. The Harbor Ledger, the city's largest newspaper, revealed that the Transit Authority had quietly delayed the tram tender twice. Councillor Rafael Mendes, who represents the suburban Eastbank wards, said his constituents would "pay for a tram they will never ride".`,
    entities: [
        { id: 'okafor', name: 'Dana Okafor', kind: 'person', summary: 'Mayor of Harbor City and author of the congestion-charge plan.', influence: 0.95, stance: 0.8, role: 'Mayor', voice: 'confident, civic, speaks in outcomes and timelines', goals: ['Pass the charge in October', 'Fund the tram lines', 'Keep the merchants on side'], talkingPoints: ['Every credit from the charge goes into the tram and the night bus — it is ring-fenced by the ordinance.', 'Eighteen percent less peak traffic is cleaner air for the Quay, not an abstraction.', 'I am open to an evening exemption if the numbers still carry the tram.'] },
        { id: 'lindqvist', name: 'Marcus Lindqvist', kind: 'person', summary: 'Council president; controls the agenda and the October vote.', influence: 0.8, stance: 0.1, role: 'Council president', voice: 'measured, procedural, hedges', goals: ['Keep the council united', 'Avoid a chaotic vote'], talkingPoints: ['Nothing is decided. The vote is in October and every ward will be heard first.', 'A plan without an exemption for evening trade is a plan that loses votes.', 'I want the tender timeline on the table before anyone asks me to commit.'] },
        { id: 'transit', name: 'Harbor Transit Authority', kind: 'organization', summary: 'Public transit operator that co-drafted the plan and runs the tram tender.', influence: 0.7, stance: 0.7, role: 'Transit operator', voice: 'official account, factual, defensive about delays', goals: ['Secure tram funding', 'Rebuild trust after the tender delays'], talkingPoints: ['The tram tender restarts next month with a fixed award date — the delay is behind us.', 'Night buses on six corridors can run within a year of the charge starting.', 'The charge is the only funding model that does not raise fares.'] },
        { id: 'merchants', name: 'Quay Merchants Association', kind: 'organization', summary: 'Waterfront business lobby demanding an evening exemption.', influence: 0.65, stance: -0.6, role: 'Business association', voice: 'practical, numbers from the till, worried', goals: ['Win an evening exemption', 'Protect weekday dinner trade'], talkingPoints: ['Weekday dinners are 40 percent of our members’ revenue. Nine credits at the door kills that.', 'Exempt the Quay after 6 pm and most of our members can live with this.', 'We are not against trams. We are against paying for them alone.'] },
        { id: 'raman', name: 'Priya Raman', kind: 'person', summary: 'Restaurateur who leads the Quay Merchants Association.', influence: 0.6, stance: -0.5, role: 'Restaurateur, association lead', voice: 'direct, anecdotal, persuasive', goals: ['Keep her restaurants full on weekday evenings'], talkingPoints: ['My Tuesday bookings are families from Eastbank who drive in. Charge them and they stay home.', 'Give us the evening exemption and I will campaign for the tram myself.', 'The Ledger’s tender story proves the city cannot deliver on time — why pay first?'] },
        { id: 'taxi', name: 'Harbor Taxi Union', kind: 'organization', summary: 'Drivers’ union opposing the charge; striking on Friday.', influence: 0.5, stance: -0.9, role: 'Union', voice: 'combative, solidarity language', goals: ['Exempt taxis', 'Show strength with the strike'], talkingPoints: ['Friday the taxis stop. Let the Quay see what a day without us looks like.', 'Taxis are public transport. Charging us is charging the people who cannot cycle.', 'Exempt licensed cabs or we strike again in October.'] },
        { id: 'pedal', name: 'Pedal Harbor', kind: 'organization', summary: 'Cycling coalition with a 14,000-signature petition for the charge.', influence: 0.55, stance: 0.9, role: 'Advocacy coalition', voice: 'energetic, data plus street-level stories', goals: ['Pass the charge', 'Add protected lanes to the plan'], talkingPoints: ['Fourteen thousand signatures in three days. The Quay wants to breathe.', 'Every city that priced its core got quieter streets within a year. Harbor is a decade late.', 'Add protected lanes along the tram route and the 18 percent becomes 25.'] },
        { id: 'eriksen', name: 'Tomas Eriksen', kind: 'person', summary: 'Engineer who founded Pedal Harbor.', influence: 0.45, stance: 0.85, role: 'Engineer, coalition founder', voice: 'nerdy, cheerful, cites studies', goals: ['Make the charge a cycling win'], talkingPoints: ['Professor Adeyemi’s model is conservative — it ignores induced cycling demand.', 'The petition grows by a thousand a day. Councillors are counting.', 'An evening exemption is fine if it ends at the tram’s first service.'] },
        { id: 'lab', name: 'Urban Mobility Lab', kind: 'organization', summary: 'Harbor University research lab that modelled the charge.', influence: 0.6, stance: 0.3, role: 'Research lab', voice: 'cautious, methodological', goals: ['Keep the debate evidence-based'], talkingPoints: ['Our model gives 18 percent less peak traffic and 42 million a year, with a confidence band of plus or minus four.', 'An exemption after 6 pm costs about nine million a year — still enough for one tram line.', 'We will publish the full model so every ward can check the numbers.'] },
        { id: 'adeyemi', name: 'Lena Adeyemi', kind: 'person', summary: 'Professor directing the Urban Mobility Lab.', influence: 0.55, stance: 0.35, role: 'Professor', voice: 'precise, patient, corrects misreadings', goals: ['Protect the integrity of the study'], talkingPoints: ['Eighteen percent is a modelled figure, not a promise. It holds if the tram opens on time.', 'The study did not take a position on taxis — exemptions are a political choice.', 'Delaying the tender twice is the biggest risk to the plan, not the merchants.'] },
        { id: 'ledger', name: 'Harbor Ledger', kind: 'organization', summary: 'The city’s largest newspaper; broke the tender-delay story.', influence: 0.75, stance: -0.1, role: 'Newspaper', voice: 'headline-driven, sceptical of everyone', goals: ['Own the story', 'Hold the Transit Authority to account'], talkingPoints: ['EXCLUSIVE: Transit Authority delayed the tram tender twice while promising trams by spring.', 'Council sources say the October vote is closer than the mayor admits.', 'Eastbank wards could decide the charge — and they do not have a tram stop.'] },
        { id: 'mendes', name: 'Rafael Mendes', kind: 'person', summary: 'Councillor for the suburban Eastbank wards; sceptical of the charge.', influence: 0.6, stance: -0.7, role: 'Councillor', voice: 'suburban, blunt, speaks for commuters', goals: ['Protect Eastbank commuters', 'Extract a tram stop for Eastbank'], talkingPoints: ['Eastbank pays for a tram it will never ride. Where is our stop?', 'Nine credits a day is 200 a month for a nurse on a night shift.', 'Give Eastbank a park-and-ride and a tram stop and we can talk.'] },
        { id: 'quay', name: 'Quay District', kind: 'place', summary: 'The downtown waterfront district the charge would cover.', influence: 0.4, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'eastbank', name: 'Eastbank', kind: 'place', summary: 'Suburban wards without a tram line; home of many commuters.', influence: 0.35, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'vote', name: 'October vote', kind: 'event', summary: 'The council vote that decides the charge.', influence: 0.5, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'tram', name: 'Tram lines', kind: 'topic', summary: 'Two new tram lines funded by the charge.', influence: 0.45, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
    ],
    relations: [
        { id: 'r1', source: 'okafor', target: 'transit', label: 'drafted the plan with', weight: 0.9 },
        { id: 'r2', source: 'okafor', target: 'vote', label: 'needs', weight: 0.8 },
        { id: 'r3', source: 'lindqvist', target: 'vote', label: 'schedules', weight: 0.9 },
        { id: 'r4', source: 'transit', target: 'tram', label: 'tenders', weight: 0.9 },
        { id: 'r5', source: 'raman', target: 'merchants', label: 'leads', weight: 1 },
        { id: 'r6', source: 'merchants', target: 'quay', label: 'trades in', weight: 0.8 },
        { id: 'r7', source: 'merchants', target: 'okafor', label: 'asked for an exemption from', weight: 0.6 },
        { id: 'r8', source: 'taxi', target: 'okafor', label: 'strikes against', weight: 0.7 },
        { id: 'r9', source: 'eriksen', target: 'pedal', label: 'founded', weight: 1 },
        { id: 'r10', source: 'pedal', target: 'okafor', label: 'petitions for', weight: 0.7 },
        { id: 'r11', source: 'adeyemi', target: 'lab', label: 'directs', weight: 1 },
        { id: 'r12', source: 'lab', target: 'okafor', label: 'modelled the charge for', weight: 0.6 },
        { id: 'r13', source: 'ledger', target: 'transit', label: 'exposed delays at', weight: 0.8 },
        { id: 'r14', source: 'mendes', target: 'eastbank', label: 'represents', weight: 1 },
        { id: 'r15', source: 'mendes', target: 'vote', label: 'swing vote in', weight: 0.7 },
        { id: 'r16', source: 'eastbank', target: 'quay', label: 'commutes into', weight: 0.5 },
        { id: 'r17', source: 'eriksen', target: 'adeyemi', label: 'cites', weight: 0.5 },
        { id: 'r18', source: 'ledger', target: 'lindqvist', label: 'quotes sources near', weight: 0.5 },
        { id: 'r19', source: 'tram', target: 'quay', label: 'serves', weight: 0.6 },
    ],
};

const LUMEN_RELEASE: Scenario = {
    id: 'lumen-release',
    title: 'Lumen Labs goes open-weights',
    tagline: 'A challenger releases its model for free. Does the incumbent lose the enterprise?',
    question: 'Will Lumen Labs’ open-weights model win more new enterprise deployments than Northstar AI over the next two quarters?',
    seed: `Lumen Labs, a four-year-old research company in Vesper City, released the weights of its flagship model, Lumen-3, under a permissive licence on Tuesday. Chief executive Ines Varga said the company would make money from hosted fine-tuning and a support tier rather than per-token fees. The release trended on Devfeed within an hour and the model topped the Clearbench leaderboard for code and retrieval tasks by Wednesday.

Northstar AI, the market leader with a closed model called Borealis, responded with a 30 percent price cut for enterprise customers and a blog post from chief scientist Dr. Hiro Tanaka questioning Lumen-3’s safety evaluations. Northstar’s largest customer, the insurer Meridian Mutual, said it would "evaluate every option" but had no plans to migrate.

Cloud provider Stratus Compute announced one-click Lumen-3 deployments within a day, undercutting Northstar’s managed service. Felix Oduya, an independent benchmark maintainer, reported that Lumen-3 lagged Borealis on long-document tasks. Developer advocate Mei Lindgren’s thread about fine-tuning Lumen-3 on a laptop was shared 60,000 times. The Vesper Tribune’s technology desk asked whether open weights could survive a serious misuse incident, and the Vesper Data Protection Office opened an informal review of both companies’ training data disclosures.`,
    entities: [
        { id: 'lumen', name: 'Lumen Labs', kind: 'organization', summary: 'Challenger lab that released Lumen-3 as open weights.', influence: 0.9, stance: 0.9, role: 'AI lab', voice: 'builder energy, transparent, a little triumphant', goals: ['Win developer mindshare', 'Convert enterprises to hosted fine-tuning'], talkingPoints: ['Lumen-3 is yours now. Weights, licence, evals — all on the repository.', 'Topped Clearbench on code and retrieval 36 hours after release.', 'We make money when you fine-tune with us, not when you talk to us.'] },
        { id: 'varga', name: 'Ines Varga', kind: 'person', summary: 'Chief executive of Lumen Labs.', influence: 0.8, stance: 0.85, role: 'CEO', voice: 'crisp, founder-visionary, quotable', goals: ['Make open weights the default', 'Reassure enterprises on safety'], talkingPoints: ['Per-token fees are a tax on building. We removed the tax.', 'Every enterprise that cannot send data outside its walls just got a frontier model inside them.', 'Our safety evals are public. Northstar’s are a blog post.'] },
        { id: 'northstar', name: 'Northstar AI', kind: 'organization', summary: 'Market leader with the closed Borealis model; cut prices 30 percent.', influence: 0.95, stance: -0.8, role: 'Incumbent AI company', voice: 'corporate, reassuring, emphasises reliability', goals: ['Retain enterprise customers', 'Frame open weights as risky'], talkingPoints: ['Borealis enterprise pricing is down 30 percent, effective today, with the same uptime guarantee.', 'Enterprises buy accountability. An open file has no on-call rotation.', 'Long-document performance is where real workloads live, and Borealis leads there.'] },
        { id: 'tanaka', name: 'Hiro Tanaka', kind: 'person', summary: 'Chief scientist at Northstar AI; questioned Lumen-3’s safety evals.', influence: 0.7, stance: -0.7, role: 'Chief scientist', voice: 'academic, pointed, footnoted', goals: ['Discredit the release on safety grounds'], talkingPoints: ['Lumen-3’s red-team report covers 400 prompts. Ours covers 40,000.', 'Open weights cannot be recalled. That is a property, not a feature.', 'Benchmarks measure what we can measure. Misuse is what we cannot.'] },
        { id: 'meridian', name: 'Meridian Mutual', kind: 'organization', summary: 'Insurer; Northstar’s largest customer, cautious about migrating.', influence: 0.7, stance: -0.3, role: 'Enterprise customer', voice: 'risk-averse, procurement language', goals: ['Avoid disruption', 'Use the moment to negotiate'], talkingPoints: ['We will evaluate every option. Migration is a two-year programme, not a tweet.', 'A 30 percent cut from our current vendor is a strong argument for staying put.', 'If Lumen-3 can run inside our data centre, our compliance team wants a look.'] },
        { id: 'stratus', name: 'Stratus Compute', kind: 'organization', summary: 'Cloud provider offering one-click Lumen-3 deployments.', influence: 0.75, stance: 0.7, role: 'Cloud provider', voice: 'salesy, fast, feature-announcement tone', goals: ['Sell compute for Lumen-3', 'Undercut Northstar’s managed service'], talkingPoints: ['One-click Lumen-3 clusters are live in all regions. Bring your weights, keep your data.', 'Our Lumen-3 endpoints cost half of Borealis managed service at the same latency.', 'Three hundred teams deployed in the first 24 hours.'] },
        { id: 'oduya', name: 'Felix Oduya', kind: 'person', summary: 'Independent benchmark maintainer; found Lumen-3 weaker on long documents.', influence: 0.55, stance: -0.1, role: 'Benchmark maintainer', voice: 'dry, tables and caveats', goals: ['Keep benchmarks honest'], talkingPoints: ['Lumen-3 wins code and retrieval, loses long-document QA by 11 points. Both things are true.', 'Leaderboards reward what gets released this week. Read the per-task tables.', 'I would like to see Lumen-3 at 128k context before anyone claims parity.'] },
        { id: 'lindgren', name: 'Mei Lindgren', kind: 'person', summary: 'Developer advocate whose laptop fine-tuning thread went viral.', influence: 0.6, stance: 0.8, role: 'Developer advocate', voice: 'enthusiastic, hands-on, screenshots', goals: ['Show what builders can do with open weights'], talkingPoints: ['Fine-tuned Lumen-3 on my laptop over lunch. It now answers in my team’s house style.', 'Sixty thousand shares later, my inbox is enterprise teams asking how.', 'The gap on long documents is real. So is the gap in who can afford Borealis.'] },
        { id: 'tribune', name: 'Vesper Tribune', kind: 'organization', summary: 'Newspaper technology desk asking whether open weights survive a misuse incident.', influence: 0.65, stance: -0.2, role: 'Newspaper', voice: 'probing, frames both sides, loves a risk angle', goals: ['Cover the story from the risk angle'], talkingPoints: ['Open weights are a gift to builders. They are also a gift to whoever misuses them first.', 'Northstar’s price cut is the clearest sign yet that the challenger landed a punch.', 'The Data Protection Office review may matter more than any benchmark.'] },
        { id: 'dpo', name: 'Vesper Data Protection Office', kind: 'organization', summary: 'Regulator reviewing both companies’ training-data disclosures.', influence: 0.6, stance: 0, role: 'Regulator', voice: 'formal, slow, neutral', goals: ['Establish disclosure standards'], talkingPoints: ['We have opened an informal review of training-data disclosures at both companies.', 'Openness of weights and openness of data are different questions.', 'Findings are expected within the quarter. No conclusions should be drawn before then.'] },
        { id: 'lumen3', name: 'Lumen-3', kind: 'asset', summary: 'The open-weights model at the centre of the story.', influence: 0.7, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'borealis', name: 'Borealis', kind: 'asset', summary: 'Northstar’s closed flagship model.', influence: 0.65, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'clearbench', name: 'Clearbench leaderboard', kind: 'topic', summary: 'Public benchmark Lumen-3 topped on code and retrieval.', influence: 0.4, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'vesper', name: 'Vesper City', kind: 'place', summary: 'Home city of Lumen Labs and the regulator.', influence: 0.3, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
    ],
    relations: [
        { id: 'r1', source: 'varga', target: 'lumen', label: 'leads', weight: 1 },
        { id: 'r2', source: 'lumen', target: 'lumen3', label: 'released', weight: 1 },
        { id: 'r3', source: 'tanaka', target: 'northstar', label: 'chief scientist of', weight: 1 },
        { id: 'r4', source: 'northstar', target: 'borealis', label: 'sells', weight: 1 },
        { id: 'r5', source: 'northstar', target: 'lumen', label: 'competes with', weight: 0.9 },
        { id: 'r6', source: 'tanaka', target: 'lumen3', label: 'questioned the safety of', weight: 0.7 },
        { id: 'r7', source: 'meridian', target: 'northstar', label: 'largest customer of', weight: 0.9 },
        { id: 'r8', source: 'stratus', target: 'lumen3', label: 'hosts', weight: 0.8 },
        { id: 'r9', source: 'stratus', target: 'northstar', label: 'undercuts', weight: 0.6 },
        { id: 'r10', source: 'oduya', target: 'clearbench', label: 'maintains benchmarks like', weight: 0.6 },
        { id: 'r11', source: 'lumen3', target: 'clearbench', label: 'topped', weight: 0.7 },
        { id: 'r12', source: 'lindgren', target: 'lumen3', label: 'fine-tuned', weight: 0.8 },
        { id: 'r13', source: 'tribune', target: 'lumen', label: 'reports on', weight: 0.5 },
        { id: 'r14', source: 'tribune', target: 'northstar', label: 'reports on', weight: 0.5 },
        { id: 'r15', source: 'dpo', target: 'lumen', label: 'reviews', weight: 0.6 },
        { id: 'r16', source: 'dpo', target: 'northstar', label: 'reviews', weight: 0.6 },
        { id: 'r17', source: 'lumen', target: 'vesper', label: 'based in', weight: 0.4 },
        { id: 'r18', source: 'oduya', target: 'borealis', label: 'benchmarked', weight: 0.5 },
        { id: 'r19', source: 'meridian', target: 'lumen3', label: 'evaluating', weight: 0.4 },
    ],
};

const LIGHTHOUSE_NOVEL: Scenario = {
    id: 'lighthouse-novel',
    title: 'The unfinished lighthouse novel',
    tagline: 'A manuscript stops at chapter nineteen. Let the characters finish it.',
    question: 'Does Elin Varro stay to keep the Saltmarsh light, or leave on the mainland ferry at the end of the novel?',
    seed: `Chapter nineteen of the unfinished manuscript ends on the night the automatic lamp arrives at Saltmarsh Point. Elin Varro, who has kept the lighthouse alone since her father Aksel died, is told by the Maritime Board’s inspector, Jonas Hale, that the station will be unmanned by midsummer and that she may apply for a post on the mainland. Her brother Teodor, a shipwright in the mainland town of Greywater, writes to say there is a room and work for her at his yard.

The island’s other inhabitants are few. Maren Solvay, who runs the ferry and the only shop, has loved Elin quietly for years and says nothing. Old Brannoch, a retired keeper who taught Aksel, insists the automatic lamp will fail in the first winter storm. The schoolteacher, Ida Ferrand, is leaving on the same midsummer ferry and urges Elin to come with her. A storm is forecast for the solstice. In the last written paragraph, Elin finds her father’s unsent letter to the Board, arguing that no lamp can read the water the way a keeper does.`,
    entities: [
        { id: 'elin', name: 'Elin Varro', kind: 'person', summary: 'The keeper of Saltmarsh light since her father died; must decide to stay or leave.', influence: 1, stance: 0.1, role: 'Lighthouse keeper', voice: 'spare, watchful, speaks in weather', goals: ['Honour her father', 'Decide before the solstice storm'], talkingPoints: ['The lamp arrived in a crate. It has never seen the sandbar move.', 'Father wrote the Board a letter he never sent. I read it twice tonight.', 'Teodor says there is a room in Greywater. I said I would think about it.'] },
        { id: 'aksel', name: 'Aksel Varro', kind: 'person', summary: 'Elin’s late father, the previous keeper; left an unsent letter to the Board.', influence: 0.7, stance: 0.8, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'hale', name: 'Jonas Hale', kind: 'person', summary: 'Maritime Board inspector overseeing the switch to the automatic lamp.', influence: 0.7, stance: -0.8, role: 'Board inspector', voice: 'polite, bureaucratic, faintly apologetic', goals: ['Automate the station by midsummer', 'Offer Elin a dignified exit'], talkingPoints: ['The station will be unmanned by midsummer. That decision was taken in the capital, not by me.', 'There is a post at the Greywater harbour office with Miss Varro’s name pencilled in.', 'Automatic lamps have run forty stations without a wreck. Sentiment is not a safety case.'] },
        { id: 'board', name: 'Maritime Board', kind: 'organization', summary: 'The authority automating the island lights.', influence: 0.6, stance: -0.9, role: 'Authority', voice: 'terse notices', goals: ['Cut keeper costs'], talkingPoints: ['Notice: Saltmarsh Point will operate as an unattended light from midsummer.', 'Keepers wishing to transfer should apply to the Greywater office before the solstice.', 'The Board records no fault with the automatic lamps in service.'] },
        { id: 'teodor', name: 'Teodor Varro', kind: 'person', summary: 'Elin’s brother, a shipwright in Greywater offering her a room and work.', influence: 0.6, stance: -0.6, role: 'Shipwright', voice: 'warm, practical, impatient with the island', goals: ['Bring his sister to the mainland'], talkingPoints: ['There is a room above the yard and more work than I can do alone. Come home, Elin.', 'Father kept that light until it killed him. It does not have to kill you.', 'The ferry runs on midsummer morning. I will be on the quay.'] },
        { id: 'maren', name: 'Maren Solvay', kind: 'person', summary: 'Runs the ferry and the island shop; loves Elin quietly.', influence: 0.65, stance: 0.6, role: 'Ferry master', voice: 'quiet, says less than she means', goals: ['Keep Elin on the island without asking'], talkingPoints: ['The ferry will run on midsummer whether or not anyone I care about is on it.', 'I stocked lamp oil again this week. Habit, I suppose.', 'Brannoch is right about the storm. He is usually right about storms.'] },
        { id: 'brannoch', name: 'Old Brannoch', kind: 'person', summary: 'Retired keeper who taught Aksel; swears the lamp will fail in the first storm.', influence: 0.55, stance: 0.9, role: 'Retired keeper', voice: 'gruff, prophetic, repeats himself', goals: ['See a keeper stay'], talkingPoints: ['First winter storm, that lamp goes dark. I have watched three of them do it.', 'Aksel could read the sandbar in fog. No clockwork does that.', 'A light is not a lamp. A light is someone awake.'] },
        { id: 'ida', name: 'Ida Ferrand', kind: 'person', summary: 'The schoolteacher, leaving on the midsummer ferry; urges Elin to come.', influence: 0.5, stance: -0.5, role: 'Schoolteacher', voice: 'bright, restless, future-tense', goals: ['Leave with a friend'], talkingPoints: ['Four pupils left this year. Next year there will be two. This island is ending, Elin.', 'Come to the mainland. There is a whole life that is not a stairwell and a lamp.', 'I bought two tickets. One of them does not have a name yet.'] },
        { id: 'saltmarsh', name: 'Saltmarsh Point', kind: 'place', summary: 'The island lighthouse station.', influence: 0.5, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'greywater', name: 'Greywater', kind: 'place', summary: 'The mainland town with the ferry, the yard and the harbour office.', influence: 0.4, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'lamp', name: 'Automatic lamp', kind: 'asset', summary: 'The machine meant to replace the keeper.', influence: 0.55, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'storm', name: 'Solstice storm', kind: 'event', summary: 'The forecast storm that will test the lamp.', influence: 0.6, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
        { id: 'letter', name: 'Aksel’s unsent letter', kind: 'asset', summary: 'The letter arguing no lamp reads the water like a keeper.', influence: 0.5, stance: 0, role: '', voice: '', goals: [], talkingPoints: [] },
    ],
    relations: [
        { id: 'r1', source: 'elin', target: 'saltmarsh', label: 'keeps the light at', weight: 1 },
        { id: 'r2', source: 'elin', target: 'aksel', label: 'daughter of', weight: 1 },
        { id: 'r3', source: 'aksel', target: 'letter', label: 'wrote', weight: 0.9 },
        { id: 'r4', source: 'letter', target: 'board', label: 'addressed to', weight: 0.6 },
        { id: 'r5', source: 'hale', target: 'board', label: 'inspects for', weight: 1 },
        { id: 'r6', source: 'hale', target: 'elin', label: 'offers a mainland post to', weight: 0.7 },
        { id: 'r7', source: 'board', target: 'lamp', label: 'installs', weight: 0.9 },
        { id: 'r8', source: 'teodor', target: 'elin', label: 'brother of', weight: 1 },
        { id: 'r9', source: 'teodor', target: 'greywater', label: 'works in', weight: 0.8 },
        { id: 'r10', source: 'maren', target: 'elin', label: 'loves', weight: 0.9 },
        { id: 'r11', source: 'maren', target: 'greywater', label: 'runs the ferry to', weight: 0.7 },
        { id: 'r12', source: 'brannoch', target: 'aksel', label: 'taught', weight: 0.8 },
        { id: 'r13', source: 'brannoch', target: 'lamp', label: 'distrusts', weight: 0.8 },
        { id: 'r14', source: 'ida', target: 'elin', label: 'urges to leave', weight: 0.6 },
        { id: 'r15', source: 'ida', target: 'greywater', label: 'leaving for', weight: 0.6 },
        { id: 'r16', source: 'storm', target: 'lamp', label: 'will test', weight: 0.8 },
        { id: 'r17', source: 'storm', target: 'saltmarsh', label: 'approaches', weight: 0.7 },
        { id: 'r18', source: 'elin', target: 'letter', label: 'found', weight: 0.8 },
    ],
};

export const SCENARIOS: readonly Scenario[] = [HARBOR_CHARGE, LUMEN_RELEASE, LIGHTHOUSE_NOVEL];

/** Finds the bundled scenario whose seed text the user is running, if any; information added later leaves the match intact. */
export function findScenarioBySeed(seed: string): Scenario | undefined {
    const trimmed = seed.trim();
    return SCENARIOS.find((scenario) => trimmed.startsWith(scenario.seed.trim()));
}
