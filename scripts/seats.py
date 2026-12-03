"""Create the positions of the seats in the hemicycle."""

import json
from pathlib import Path

import numpy as np
import matplotlib.pyplot as plt


width = 1000
height = 500
radius = 0.9 * height
centerX = width / 2
centerY = 0.05 * height

nb_dots = 577
nb_circles = 10
spacing = (5.5 * np.pi * radius) / (nb_dots - nb_circles)

positions = []
for k in range(1, nb_circles + 1):
    current_radius = k * radius / nb_circles
    nb_dots_k = round(1 + current_radius * np.pi / spacing)
    theta = np.pi / (nb_dots_k - 1)
    for i in range(nb_dots_k):
        angle = min(i * theta, np.pi)
        positions.append((
            centerX + current_radius * np.cos(angle), 
            centerY + current_radius * np.sin(angle)
        ))  

positions.sort(key=lambda x: -np.arctan2(x[1] - centerY, x[0] - centerX))


X = [x[0] for x in positions]
Y = [x[1] for x in positions]

plt.figure(figsize=(16, 8))
plt.scatter(X, Y, s=0)
for idx, (x, y) in enumerate(zip(X, Y)):
    plt.text(x, y, str(idx), fontsize=6, ha='center', va='center')
plt.axis("equal")
plt.show()


positions_json = [{'x': x[0], 'y': x[1]} for x in positions]
output_path = Path(__file__).resolve().parent.parent / 'data' / 'seats.json'
with open(output_path, 'w') as json_file:
    json_file.write(json.dumps(positions_json, indent=4))
