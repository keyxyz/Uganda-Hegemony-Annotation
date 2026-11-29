// External links shown under "Resources" in the sidebar.
// `onboardedOnly` links are shown only to onboarded annotators and admins.

export interface ResourceLink {
  label: string
  url: string
  onboardedOnly?: boolean
}

export const RESOURCE_LINKS: ResourceLink[] = [
  {
    label: "Annotation guidelines",
    url: "https://drive.google.com/file/d/1Kuw8nA1v3RSPoc0Eog0Wt1zrc3fD_MYr/view?usp=sharing",
  },
  {
    label: "Peer review guidelines",
    url: "https://drive.google.com/file/d/18DQC_VK6z3JY2wc2K-gp4I5sHp6yiWZP/view?usp=share_link",
  },
  {
    label: "Training video",
    url: "https://drive.google.com/file/d/1CoQFnuNzxFdXvoR2Rihsxa_wA9D8uo1y/view?usp=share_link",
  },
  {
    label: "Timesheet",
    url: "https://docs.google.com/spreadsheets/d/13oEnf-RVW7zAfsqBnALwMBLsRJruaxcHPZvD_ZAOQrM/edit?usp=sharing",
    onboardedOnly: true,
  },
]
