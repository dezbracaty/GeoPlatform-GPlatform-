# Cardiac Atlas reference geometry

Kristen Browne and Heidi Schlehlein, Human Reference Atlas (HuBMAP), from the
National Library of Medicine Visible Human Dataset. Both digital objects were
published in June 2024 under Creative Commons Attribution 4.0 International.

- [3D Reference Organ for Heart, Female, v1.3](https://doi.org/10.48539/HBM449.SHRV.225)
- [3D Reference Organ for Blood Vasculature, Female, v1.3](https://doi.org/10.48539/HBM322.KKFC.394)
- [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The app imports the original heart GLB and a subset of the vascular GLB.
The subset preserves indexed triangles, source positions, normals and node
metadata. The app converts meters to millimeters in a translated, Z-up frame,
applies illustrative colors and allows interactive surface clipping. These
adaptations and the extract are included in the following website credit.

> Anatomy by Kristen Browne and Heidi Schlehlein, Human Reference Atlas
> (HuBMAP), Heart and Blood Vasculature, Female v1.3, CC BY 4.0.
> Vascular subset with illustrative materials and interactive surface sections.

Place this credit with the website images and video, linking the two source
records and license above. This is public reference geometry for teaching and
research. It depicts static surfaces from a reference donor.

## Inputs

- [Heart GLB](https://cdn.humanatlas.io/digital-objects/ref-organ/heart-female/v1.3/assets/3d-vh-f-heart.glb), SHA-256 `98f66e46b149bfc3836592d9404c50290e21d302ec55c98813435e2d9847b1d9`
- [Full vascular GLB](https://cdn.humanatlas.io/digital-objects/ref-organ/blood-vasculature-female/v1.3/assets/3d-vh-f-blood-vasculature.glb), SHA-256 `6bf794b4255c254d03afe254f765c93e7394e4397068268d4eaa3cde50ffdf60`
- Extract with `python3 subset_vessels.py <full-vascular.glb> vessels.glb`. Extract SHA-256 `0f6197dbff06530c7ef528a6be54a3f7de2fa26fa39256a67df233bb049c1aec`.

Source nodes with conflicting labels and mesh names are excluded (inferior
pulmonary veins and the anterior descending branch). The project uses the
published upper segments of the inferior vena cava and descending aorta.
