# Sources

Every public source used by the scenarios in `data/scenarios/` and the controls in `data/controls/`, all checked on **2026-11-30**. Each scenario file repeats the citation next to the number it supports, in a `basis` field, alongside the assumptions used to scale it to a small Malaysian business. `npm test` fails if any number has no basis.

| # | Publisher | Title | Year | Used for | Scenarios |
|---|---|---|---|---|---|
| 1 | Jabatan Perlindungan Data Peribadi (JPDP) | [Akta 709, Cetakan Semula (as at 15 Sep 2026, incorporating Act A1727)](https://www.pdp.gov.my/wp-content/uploads/2026/10/Akta-709-cetakan-semula-2026-BM.pdf) | 2026 | PDPA penalties, read from the official text: s5(2) up to RM1,000,000 and/or 3 years; s12B(3) failing to notify up to RM250,000 and/or 2 years; s132(1) compound up to 50% of the maximum fine | Ransomware, BEC, PDPA breach, lost laptop |
| 2 | JPDP | [Guideline: Data Breach Notification, v1.0](https://www.pdp.gov.my/wp-content/uploads/2025/08/GP_DBN_ENG.pdf) | 2025 | "Significant scale" means more than 1,000 people (para 5.3); 72-hour notice to the Commissioner. Decides when secondary loss applies | Ransomware, BEC, PDPA breach, lost laptop |
| 3 | Sophos | [The State of Ransomware 2025 (press release)](https://www.sophos.com/en-us/press/press-releases/2025/06/nearly-half-companies-opt-pay-ransom-sophos-report-finds) | 2025 | Average recovery cost USD 1.53M; median ransom USD 1M; median demand under USD 350k for revenue ≤ USD 250M; exploited vulnerabilities top root cause; half had data encrypted. Scaled down heavily | Ransomware |
| 4 | Verizon | [2025 DBIR (news release)](https://www.verizon.com/about/news/2025-data-breach-investigations-report) | 2025 | Ransomware in 88% of SMB breaches; median ransom paid USD 115,000 | Ransomware |
| 5 | IBM | [Cost of a Data Breach Report 2025 (X-Force summary)](https://www.ibm.com/think/x-force/2025-cost-of-a-data-breach-navigating-ai) | 2025 | Global average USD 4.44M. Context for cost categories only; far too large for a 9-person clinic | PDPA breach |
| 6 | The Vibes, reporting Kaspersky | [Malaysia suffers RM7.5 million losses from BEC since 2023](https://www.thevibes.com/articles/lifestyles/110211/malaysia-suffers-rm7.5-million-losses-from-business-email-compromise-since-2023-kaspersky) | 2025 | BEC losses in Malaysia over RM7.5M (2023 to mid-2025); 64,778 phishing attempts on companies; reported incidents RM250k to RM6.2M | BEC |
| 7 | The Vibes, reporting a Home Ministry written reply (PDRM data) | [Total of RM1.57 billion lost to online fraud in 2024](https://www.thevibes.com/articles/news/112602/total-of-rm1.57-billion-lost-to-online-fraud-in-2024-up-84-from-previous-year) | 2025 | RM1.57B across 35,368 online fraud cases, about RM44,000 per case | BEC |
| 8 | The Star, reporting MyCERT | [Cyber fraud cases continue to surge in 2Q](https://www.thestar.com.my/news/nation/2025/08/15/cyber-fraud-cases-continue-to-surge-in-2q) | 2025 | Q2 2025: 2,058 incidents; fraud 80%, intrusion 6%, data breach 5% | Ransomware, PDPA breach |
| 9 | Bank Negara Malaysia | [Exchange rate API, USD](https://api.bnm.gov.my/public/exchange-rate/USD) | 2026 | USD to RM conversion: 4.1060 buying / 4.1310 selling on 30 Nov 2026; scenarios use RM4.12 | All |

## Control sources (Phase 3)

| # | Publisher | Title | Year | Used for | Controls |
|---|---|---|---|---|---|
| 10 | Microsoft Research (Meyer et al.) | [How effective is multifactor authentication at deterring cyberattacks?](https://arxiv.org/abs/2305.00945) | 2023 | MFA cut account-compromise risk by 99.22% (98.56% with leaked credentials). Scaled down because account takeover is only one route in each scenario | MFA |
| 11 | UC San Diego | [Cybersecurity training programs don't prevent employees from falling for phishing scams](https://today.ucsd.edu/story/cybersecurity-training-programs-dont-prevent-employees-from-falling-for-phishing-scams) | 2025 | Randomised study of 19,500+ staff: no significant effect from annual training. Sets training's effect at 0% to 10% | Phishing training |
| 12 | Microsoft | [Microsoft Defender for Business](https://www.microsoft.com/en-us/security/business/endpoint-security/microsoft-defender-business) | 2026 | USD 3.00 per user per month, paid yearly (about RM148 a year) | EDR |
| 13 | Backblaze | [B2 Cloud Storage pricing](https://www.backblaze.com/cloud-storage/pricing) | 2026 | USD 6.95 per TB per month, the cloud half of the backup cost | Offline backups |
| 14 | CISA | [#StopRansomware Guide](https://www.cisa.gov/stopransomware/ransomware-guide) | 2023 | Keep offline, encrypted, tested backups, because ransomware targets reachable backups | Offline backups |
| 15 | National Cyber Security Centre (Ireland) | [Business Email Compromise guidance](https://ncsc.gov.ie/pdfs/NCSC_BEC_Guidance.pdf) | 2025 | Use a strict call-back process for any change in bank details | Payment call-back |
| 16 | UK Government (business.gov.uk) | [Avoiding online scams and fraud](https://www.business.gov.uk/support/digital-technology-cyber-security/avoiding-online-scams-fraud/) | 2026 | Verify requests using known and trusted contact methods | Payment call-back |
| 2, 3 | JPDP; Sophos | (above) | | Encrypted lost laptop not notifiable (DBN guideline examples); exploited vulnerabilities top ransomware root cause; 54% restored from backups | Disk encryption, close exposure, backups |

Effect sizes without a study, and costs without a verified Malaysian price list, are labelled assumptions in each control file. That covers email filtering and training prices, IT setup time, 4G backup and UPS prices, and the cyber insurance premium.

## Company profiles

The five companies are fictional and come from the SME Compliance Toolkit case studies (headcount, records held, planted security gaps). Their **revenue is not in those profiles**, so it is labelled an assumption in every file: cafe RM480k, online shop RM600k, tuition centre RM450k, GP clinic RM1.2M, accounting firm RM1.8M a year.

## Weak spots, stated plainly

- **Frequency is mostly assumption.** No public Malaysian source gives attack attempts per business per year. MyCERT and PDRM counts show which threats are common, not how often one small firm is targeted.
- **Global surveys are for larger firms.** Sophos surveys organisations with 100 to 5,000 staff; IBM's averages are for large breaches. Both are used for shape and as an upper anchor, then scaled down with the reasoning written in the file.
- **Secondary sources for some figures.** The BEC, PDRM and MyCERT numbers come from news reports of the original data, not the original reports. The PDRM article mixes year comparisons, so its per-case average is rough.
- **POS outage and lost laptop rest on assumptions.** No suitable Malaysian figures were found for small-shop outage rates or per-device loss rates.
- **Control effects are mostly assumptions.** Only MFA (account takeover) and training (no effect) have a study behind the size of the effect, and neither was done on Malaysian small businesses. The call-back, backup and encryption effects rest on official guidance that says *what* to do, not *how much* it helps.
- **The cyber insurance premium is a placeholder.** No published premium for Malaysian small-business cyber cover was found, and insurers quote case by case. Replace it with a broker quote before relying on the insurance ranking.
- **Not used:** IBM's ASEAN-specific breach cost (couldn't open the IBM regional page to confirm the figure), and JPDP's published compound cases (the list page didn't render amounts when fetched).
