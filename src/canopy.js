// Wild-canopy.ipynb A100 results per 1,000 rays at nine grazing angles.
// First array gives grass coverage. Second array gives bounce contribution.
export const canopy={
 prairie:[[996,980,952,916,863,791,703,620,616],[211,207,202,195,184,170,153,136,130]],
 dunes:[[713,505,373,291,221,167,125,96,87],[178,126,94,74,57,43,33,25,22]],
 snow:[[787,592,453,362,280,214,162,125,113],[181,137,105,85,66,51,39,30,26]],
 jungle:[[998,990,972,949,910,855,779,705,709],[204,202,199,194,187,177,163,149,145]]
}

// Projected area and projected tip-height integral per 100,000 samples.
// Cell 52, exact ribbon silhouettes on the two unseen meadow seeds.
// Columns are the calm, leaning and flattened views at the same nine angles.
export const ribbon=[
 [99998,99993,99721,73299,59897,30960],
 [99743,99362,95561,62842,50205,24379],
 [98062,96444,87376,54394,42670,19811],
 [94624,91507,79107,47626,36878,16952],
 [87982,83471,70362,40121,30936,14757],
 [78313,73625,63247,32693,25838,13443],
 [65878,63654,58691,25485,22053,12789],
 [50144,54992,56134,18303,19641,12484],
 [39029,50606,54803,13803,18622,12334]
]
