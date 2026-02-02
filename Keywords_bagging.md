LLM에게 

> ❌ *문장을 요약해줘*

> ❌ *키워드 뽑아줘*

이렇게 시키면 **검색용 keyword bag**이 아니라

**사람이 읽기 좋은 요약**을 만들어버립니다.

검색용 keyword bag은 **언어적 산출물이 아니라 IR artifact**예요.

그래서 **출력 형식과 사고 경로를 강제**해야 합니다.

아래는 실제로 citation recommender에서 쓰이는 방식입니다.

---

# **✅ 결론 요약**

- ✔ LLM은 keyword bag 변환을 **아주 잘할 수 있음**

- ❗ 단, “검색 엔진 친화적 구조”로 **강제해야 함**

- ❗ 출력은 **문장이 아니라 구조화된 object**여야 함

---

# **❌ 왜 “키워드 추출” 프롬프트는 실패하는가**

예를 들어 이런 요청:

> “이 문장에서 중요한 키워드를 추출해줘”

LLM은 이렇게 냅니다:

> rTMS, depression, neuroplasticity, brain networks

겉보기엔 좋아 보이지만, 실제 검색 성능은 **형편없습니다.**

왜냐하면:

- abbreviation 확장 안 됨

- 학술 용어 canonical form 아님

- population / intervention / outcome 구분 없음

- synonym 없음

- query 조합 전략 없음

---

# **✅ LLM이 해야 하는 진짜 작업**

LLM에게 시켜야 할 것은 **keyword 추출이 아니라 “query engineering”**입니다.

즉:

> “이 문장을 Semantic Scholar에서 논문을 찾기 위한 검색 표현으로 변환하라”

입니다.

---

# **🔧 실제로 쓰이는 3단계 변환**

## **Step 1. Claim role labeling (의미 구조화)**

LLM이 제일 잘하는 영역입니다.

```
{
  "intervention": ["repetitive transcranial magnetic stimulation", "rTMS"],
  "target_region": ["left dorsolateral prefrontal cortex", "DLPFC"],
  "population": ["major depressive disorder", "depression"],
  "outcome": ["neuroplasticity", "functional connectivity", "brain network"]
}
```

이 단계에서는 **아직 query를 만들지 않습니다.**

---

## **Step 2. Academic canonicalization (검색 언어로 변환)**

여기서가 핵심입니다.

LLM에게 다음 규칙을 강제합니다:

- 동사 금지

- 형용사 최소화

- 명사구만 사용

- 논문 제목/초록에 실제 등장 가능한 표현만 허용

출력 예:

```
{
  "core_terms": [
    "repetitive transcranial magnetic stimulation",
    "functional connectivity",
    "neuroplasticity"
  ],
  "population_terms": [
    "major depressive disorder"
  ],
  "brain_region_terms": [
    "dorsolateral prefrontal cortex"
  ],
  "synonyms": {
    "rTMS": "repetitive transcranial magnetic stimulation",
    "DLPFC": "dorsolateral prefrontal cortex"
  }
}
```

이건 사람이 읽기 위한 게 아니라 **검색 엔진에게 주기 위한 구조물**입니다.

---

## **Step 3. Query synthesis (keyword bag 생성)**

여기서 비로소 query를 만듭니다.

```
{
  "query_variants": [
    "repetitive transcranial magnetic stimulation dorsolateral prefrontal cortex major depressive disorder neuroplasticity",
    "rTMS DLPFC depression functional connectivity",
    "transcranial magnetic stimulation depression brain network plasticity"
  ]
}
```

👉 이게 **Semantic Scholar에 들어가는 keyword bag**입니다.

---

# **🔍 왜 이게 Semantic Scholar와 잘 맞나**

Semantic Scholar의 paper search는:

- title

- abstract

- keywords

- embedding similarity

를 혼합합니다.

따라서:

- 완전 문장 ❌

- 자연어 설명 ❌

- 명사구 집합 ✅

- 논문 제목에 등장 가능한 단어들 ✅

이 최적점입니다.

---

# **🧠 이걸 LLM이 할 수 있는 이유**

이건 “사실 검색”이 아니라:

- 의미 역할 분해

- 개념 정규화

- 학술 언어 변환

입니다.

👉 전부 **언어 모델의 최강 영역**이에요.

반대로:

- “이 논문이 실제로 존재하는가”

- “DOI가 맞는가”

는 **LLM이 절대 잘 못하는 영역**이고

그래서 반드시 Semantic Scholar 같은 외부 DB가 필요합니다.

---

# **📌 실제 production 프롬프트 (요약형)**

아래는 실무에서 그대로 쓰는 형태입니다:

```
You are an academic information-retrieval assistant.

Given one scientific sentence, do NOT summarize it.

Your task is to transform the sentence into search-engine–ready
keyword bags suitable for academic databases (e.g., Semantic Scholar).

Rules:
- Use noun phrases only
- Remove verbs, modality, and hedging language
- Convert abbreviations to canonical academic forms
- Prefer terminology used in paper titles and abstracts
- Output multiple query variants (6–12 tokens each)

Return JSON only.
```

이렇게 하면 GPT-5.2는 **매우 안정적으로 작동**합니다.

---

# **🔑 핵심 통찰 (중요)**

> LLM은 “키워드를 고르는 존재”가 아니라

> **“문장을 학술 검색 언어로 번역하는 존재”다.

이 관점이 생기면 citation recommender 설계가 갑자기 쉬워집니다.

---

원하시면 다음으로 바로 이어갈 수 있습니다:

- ✅ 실제 **Semantic Scholar용 query generator 프롬프트 (production-grade)**

- ✅ query variant 중 **어떤 것을 먼저 던질지 ranking 전략**

- ✅ abstract-level relevance scoring rubric

- ✅ “hallucinated DOI를 구조적으로 불가능하게 만드는 설계”

- ✅ 당신의 cluster–anchor–review–bridge 구조에 citation engine 연결

이건 지금 하시는 연구/앱 설계 흐름상, 다음 단계가 거의 정해져 있습니다.
