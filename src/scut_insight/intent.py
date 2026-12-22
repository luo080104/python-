"""Shared query cues for the classroom and browser rankers.

No article IDs or dates are used here. Prefer an action in its own sentence,
with the named subject in that same sentence, paragraph or headline.
"""

import re
from functools import lru_cache

from .campus import FLAGS, QUANTITIES, SPEC
from .excerpts import sentence_spans

# Each entry is [query expression, source expression, reading hint, optional exclusion].
DAY = r"(?:哪天|哪一天|具体日期|确切日期|几号|几月几[日号])"
DAY_QUERY = rf"揭牌.{{0,8}}{DAY}|{DAY}.{{0,8}}揭牌|(?:what (?:day|date)|which day|exact date).{{0,90}}(?:unveil|inaugurat)"
DAY_PROOF = r"\b(?:unveiled|inaugurated) on (?:[a-z]+ [0-9]{1,2}\b|[0-9]{1,2} [a-z]+\b)"
UNCONFIRMED = r"\b(?:not|never|would|will|to be|may be|could be|scheduled|expected)\b.{0,35}\b(?:unveiled|inaugurated|opened)\b"
CUES = [
    [
        r"原计划|计划.{0,8}揭牌|预计|预定|拟于|scheduled|planned",
        r"\b(?:scheduled|plans? to|planned|expected to|will be)\b",
        "计划安排",
    ],
    [
        DAY_QUERY
        + r"|已经?揭牌|揭牌了|后来.{0,10}揭牌|正式揭牌|实际.{0,5}揭牌|been unveiled|already unveiled|was.{0,70}unveiled",
        r"\b(?:unveiled|was inaugurated|has opened)\b",
        "已发生的进展",
        UNCONFIRMED,
    ],
    [
        r"开幕|开学典礼|开营|开班|启动|opening ceremony",
        r"\b(?:officially launched|launched (?:its|the)|officially opened|open(?:s|ed) (?:on|at|in)|opening ceremony|kicked off)\b",
        "开幕与启动",
    ],
    [
        r"闭幕|结业|结束|结营|closing ceremony",
        r"\b(?:concluded|closed|closing ceremony|came to an end)\b",
        "闭幕与结业",
    ],
    [r"混双|混合双打|mixed doubles", r"\bmixed doubles\b", "混合双打"],
    [r"女双|女子双打|women['’]s doubles", r"\bwomen['’]s doubles\b", "女子双打"],
    [r"男双|男子双打|\bmen['’]s doubles", r"\bmen['’]s doubles\b", "男子双打"],
    [
        r"来访|到访|访问华工",
        r"\b(?:visited|visits|visit to) (?:the )?(?:SCUT|South China University of Technology)\b",
        "来校访问",
    ],
    [
        r"国际学生|留学生|international students",
        r"\binternational students?\b",
        "国际学生",
    ],
    [r"国际教师|外籍教师", r"\binternational (?:faculty|teachers?)\b", "国际教师"],
    [
        r"团队是谁|谁研究|谁发明|谁开发|由谁领导|哪个团队|哪位教授",
        r"\b(?:led by|developed by|professors?|researchers? from)\b",
        "研究团队",
    ],
    [
        r"(?:合唱|歌手|choir|singers?).{0,20}(?:几名|多少|几位|几个?人)|(?:几名|多少|几位|几个?人|how many).{0,20}(?:合唱|歌手|choir|singers?)",
        r"\b[0-9,]+ (?:young |student )?(?:singers?|choristers?|choir members?)\b",
        "参演人数",
    ],
    [
        r"(?:酒店|宾馆|下榻|\bhotel\b|where did .{1,80} stay)",
        r"\b(?:hotel|stayed (?:at|in)|lodged at|inn|resort)\b",
        "住宿地点",
    ],
    [
        r"(?:几项|多少|how many).{0,18}(?:科学技术奖|科技奖|[一二三]等奖|awards?|prizes?)|(?:科学技术奖|科技奖).{0,15}(?:几项|多少)",
        r"\b[0-9,]+ (?:(?:first|second|third)[ -])?(?:awards?|prizes?)\b",
        "获奖数量",
    ],
    [
        r"(?:哪个|什么|哪座|哪个校区的)广场|(?:在哪|地点|何处|哪里|where).{0,20}(?:举办|举行|held)|(?:举办|举行).{0,6}(?:在哪|地点|何处|哪里)",
        r"\b(?:held|took place|hosted) (?:at|in)\b",
        "举办地点",
    ],
    [r"任命|任校长|当选", r"\b(?:appointed|elected|named)\b", "人事任免"],
]
SUBJECTS = [
    [r"第(?:二|2)(?:届|次)", r"\b(?:2nd|second)\b"],
    [r"第(?:三|3)(?:届|次)", r"\b(?:3rd|third)\b"],
    [r"第(?:四|4)(?:届|次)", r"\b(?:4th|fourth)\b"],
    [r"合唱|choir", r"\b(?:choir|choral)\b"],
    [r"文化节|cultur(?:al|e) festival", r"\bcultur(?:al|e) festival\b"],
    [r"科学技术奖|科技奖", r"\bscience and technology awards?\b"],
    [r"广东省|guangdong", r"\bguangdong\b"],
    [r"亚太经合|\bAPEC\b", r"\bAPEC\b"],
    [r"新生|freshmen", r"\bfreshm[ae]n\b"],
    [r"免疫治疗", r"immunotherapy"],
    [r"巴里|\bBari\b|\bPOLIBA\b", r"\b(?:Bari|POLIBA)\b"],
    [r"孔子学院|孔院|Confucius Institute", r"\bConfucius\b"],
    [r"暑期学校|暑校|暑假学校|summer school", r"\bsummer school\b"],
    [r"新工科|emerging engineering", r"\bemerging engineering\b"],
    [r"羽毛球|badminton", r"\b(?:BWF|badminton|shuttle(?:r|cock)s?)\b"],
    [r"马来西亚|大马|Malaysia", r"\bMalaysia\b"],
]
WIN = [
    r"冠军|夺冠|谁赢|who won",
    r"\b(?:to win|won|claimed|secured|captured|clinched)\b",
]
NUMBER = [
    r"几名|多少|几位|几个?人|how many",
    r"\d+\s+(?:international|students|faculty|teachers|(?:young |student )?(?:singers?|choristers?|choir members?)|(?:(?:first|second|third)[ -])?(?:awards?|prizes?))",
]
SPECIFIC = [
    [r"一等奖|first[ -]prizes?", r"\bfirst[ -]prizes?\b"],
    [r"二等奖|second[ -]prizes?", r"\bsecond[ -]prizes?\b"],
    [r"三等奖|third[ -]prizes?", r"\bthird[ -]prizes?\b"],
    [r"广场|\bsquare\b", r"\b(?:square|plaza)\b"],
]
RULES = dict(
    cues=CUES,
    subjects=SUBJECTS,
    modifiers=[WIN, NUMBER, *SPECIFIC],
    day_query=DAY_QUERY,
    day_proof=DAY_PROOF,
)


# Keep the exported classroom rules immutable. Only interactive search adds
# reader-specific quantity/actor pairs and the broader number modifier.
READER_CUES = [*QUANTITIES, *CUES, *SPEC["extraCues"]]
READER_MODIFIERS = [
    [trigger, "|".join([proof, *(r[1] for r in QUANTITIES)]) if re.search(trigger, "多少") else proof]
    for trigger, proof in RULES["modifiers"]
]


@lru_cache(maxsize=256)
def match_intent(query, *, reader=False):
    cues = READER_CUES if reader else CUES
    flags = FLAGS if reader else re.I
    cue = next((r for r in cues if re.search(r[0], query, flags)), None)
    if not cue:
        return None

    def active(rules):
        return [re.compile(r[1], re.I) for r in rules if re.search(r[0], query, flags)]

    return (
        cue[2],
        re.compile(cue[1], re.I),
        active(SUBJECTS),
        active(READER_MODIFIERS if reader else RULES["modifiers"]),
        re.compile(cue[3], re.I) if len(cue) > 3 else None,
    )


def evidence_for(intent, title, passages, terms, tokenize):
    _, action, subjects, modifiers, exclude = intent
    top, quote = None, None
    title_hits = [bool(rule.search(title)) for rule in subjects]
    for p in passages:
        nearby = [
            hit or bool(rule.search(p.text)) for hit, rule in zip(title_hits, subjects)
        ]
        if not all(nearby):
            continue
        for i, j in sentence_spans(p.text):
            text = p.text[i:j]
            # A short unpunctuated caption alone cannot confirm an event.
            if len(text.split()) < 14 and not re.search(r"[.!?]", text):
                continue
            if not action.search(text) or not all(m.search(text) for m in modifiers):
                continue
            if exclude and exclude.search(text):
                continue
            overlap = len(terms.intersection(tokenize(text)))
            if not overlap:
                continue
            key = (
                sum(bool(m.search(text)) for m in subjects),
                overlap,
            )
            if top is None or key > top:
                top = key
                quote = dict(passage_id=p.passage_id, start=i, end=j, text=text)
    return quote
