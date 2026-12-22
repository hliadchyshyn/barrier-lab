/**
 * Works the calculations and reference values rest on, alphabetical as in a paper's reference list.
 * The method texts cite them by number ([1], [2]…), so keep this order in step with methods.* in the locales.
 */
export const REFERENCES: { text: string; url?: string }[] = [
  {
    text: 'Ardiansyah A., Rusdiana A., Budiana D., Sunaryadi Y., Kurniawan T. (2026). Kinematic profile of the sideways shot put technique: baseline data for Indonesian athletes. Jurnal Pendidikan Jasmani dan Olahraga, 11(1), 32–42.',
    url: 'https://doi.org/10.17509/jpjo.v11i1.94837',
  },
  {
    text: 'Ariel G., Penny A., Probe J., Finch A. (2005). Biomechanical analysis of the shot-put event at the 2004 Athens Olympic Games. Proceedings of the 23rd ISBS, Beijing, 271–274.',
  },
  {
    text: 'Bazarevsky V., Grishchenko I., Raveendran K., Zhu T., Zhang F., Grundmann M. (2020). BlazePose: on-device real-time body pose tracking. arXiv:2006.10204.',
    url: 'https://arxiv.org/abs/2006.10204',
  },
  {
    text: 'Delecluse C., Van Coppenolle H., Willems E., Van Leemputte M., Diels R., Goris M. (1995). Influence of high-resistance and high-velocity training on sprint performance. Medicine & Science in Sports & Exercise, 27(8), 1203–1209.',
  },
  {
    text: 'Hanley B. et al. (2021). Biomechanics of world-class men and women hurdlers. Frontiers in Sports and Active Living, 3, 704308.',
    url: 'https://doi.org/10.3389/fspor.2021.704308',
  },
  {
    text: 'Mattes K., Wolff S., Alizadeh S. (2021). Kinematic stride characteristics of maximal sprint running of elite sprinters – verification of the "Swing-Pull Technique". Journal of Human Kinetics, 77, 15–24.',
    url: 'https://doi.org/10.2478/hukin-2021-0008',
  },
  {
    text: 'Mero A., Komi P. V., Gregor R. J. (1992). Biomechanics of sprint running: a review. Sports Medicine, 13(6), 376–392.',
  },
  {
    text: 'Morin J.-B., Samozino P. (2017). A spreadsheet for sprint acceleration force-velocity-power profiling (split-time method).',
  },
  {
    text: 'Samozino P., Rabita G., Dorel S., Slawinski J., Peyrot N., Saez de Villarreal E., Morin J.-B. (2016). A simple method for measuring power, force, velocity properties, and mechanical effectiveness in sprint running. Scandinavian Journal of Medicine & Science in Sports, 26(6), 648–658.',
  },
  {
    text: 'Schaa W. (2010). Biomechanical analysis of the shot put at the 2009 IAAF World Championships in Athletics. New Studies in Athletics, 25(3/4), 9–21.',
  },
  {
    text: 'Walker J. et al. (2021). Kinematic factors associated with start performance in world-class male sprinters. Accepted manuscript, University of Gloucestershire eprint 9874.',
    url: 'https://eprints.glos.ac.uk/9874/',
  },
];

/** Method sections; each body is a locale key methods.<id>.body citing REFERENCES by number. */
export const METHOD_SECTIONS = ['video', 'pose', 'hurdles', 'sprint', 'sprintPhases', 'fv', 'shot', 'elite'] as const;
