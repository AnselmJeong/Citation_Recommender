---
name: citation-recommender
description: Suggest relevant academic citations to the given paragraph. Validate and rank LLM-suggested citations using OpenAlex API. Use when (1) User wants to find relevant and real citations for a given paragraphs.
---

# Citation Recommender

Recommend citations using LLM. Validate and rank them using OpenAlex database.

## Running Python
python executable is located in `./.venv/bin` subfolder in this skill directory.

## Workflow

### 1. Get Citation Suggestions

First, suggests FIVE relevant papers for the provided paragraph.
Provide exact paper titles (not paraphrased)
Include DOI if possible

When suggesting citations, strictly follow this format:
- bullet list of strings formatted as "author list, year, title, journal, doi, Reason to recommend this paper" for each citation.
- No other output such as introduction, concluding remarks etc.

### 2. Parse Citations

Extract structured data from LLM suggestions using `parse_citation.py`:

```bash
python3 scripts/parse_citations.py -i llm_output.txt -o citations.json
```

### 3. Validate and Rank

Verify citations against OpenAlex and calculate importance scores using `validate_citations.py`:

```bash
python3 scripts/validate_citations.py -i citations.json
```

**Importance score factors (0-100):**

- Citation count: 70 pts (log scale)
- Recency (≤5 years): 20 pts
- DOI available: 10 pts

### 4. Output

* List of validated citations.
* Show output to the stdout.
* Example:

```markdown
### 1. Resting-State Functional Connectivity in Major Depression: Abnormally Increased Contributions from Subgenual Cingulate Cortex and Thalamus
- **Status**: ✅
- **Author**: Ed Bullmore & Olaf Sporns
- **DOI**: [10.1016/j.biopsych.2006.09.020](https://doi.org/10.1016/j.biopsych.2006.09.020)
- **Year**: 2007
- **Journal**: Biological Psychiatry
- **Score**: 100.0
- **Reason**: This seminal study provides early evidence for increased DMN connectivity (particularly in the subgenual cingulate) in depression, fitting with the concept of a strong, maladaptive attractor state.

### 2. The default mode network and self-referential processes in depression
- **Status**: ✅
- **Author**: Miriam R Linver, Jodie L Roth, Jeanne Brooks-Gunn
- **DOI**: [10.1073/pnas.0812686106](https://doi.org/10.1073/pnas.0812686106)
- **Year**: 2009
- **Journal**: Proceedings of the National Academy of Sciences
- **Score**: 98.2
- **Reason**: This paper connects the DMN to self-referential processing (rumination) in depression and suggests that DMN "hotspots" may represent physiological attractor states.
```



## 5. Full pipeline from LLM produced text:

```bash
cat llm_suggestions.txt | python3 scripts/parse_citations.py | python3 scripts/validate_citations.py
```

## 6. Environment

This skill uses UV for Python package management. All Python commands must be run with `uv run`:

- Run scripts: `uv run python script.py`
- Run with dependencies: `uv run --with pandas python script.py`
- Install packages: `uv add package_name`

DO NOT use `pip install` or `python` directly. Always prefix with `uv run`.

## OpenAlex API Details

See `references/api_reference.md` for OpenAlex/CrossRef API details and importance score formula.



