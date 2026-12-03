let ctx = {
    width: 1000,
    height: 500,
    widthMap: 600,
    heightMap: 600,
    choice_made: false
};

// Display names of the vote categories (keys of the election data)
const CATEGORY_LABELS = {
    abstentions: "abstentions",
    inscrits: "registered voters",
    votants: "voters",
    blancs: "blank votes",
    nuls: "invalid votes",
    exprimes: "valid votes"
};

let svgMap = d3.select("#chartContainer")
    .append("svg")
    .attr("class", "map")
    .attr("width", ctx.widthMap)
    .attr("height", ctx.heightMap);

let svg = d3.select("#chartContainer")
    .append("svg")
    .attr("class", "seats")
    .attr("width", ctx.width)
    .attr("height", ctx.height);


function loadData() {
    Promise.all([
        d3.json("data/legislatures.json"),
        d3.json("data/parliamentary_groups.json"),
        d3.json("data/seats.json"),
        d3.json("data/contour-des-departements.geojson"),
        d3.json('data/legi_communes.json')
    ]).then(([legislaturesData, groupsInfo, seats, departments, elections]) => {
        ctx.legislatures = legislaturesData.legislatures;
        ctx.groupsInfo = groupsInfo.groupes;
        ctx.seats = seats;
        ctx.departments = departments;
        ctx.elections = elections;


        // Legislature selector

        const legislatureSelector = document.getElementById("legislatureSelector");

        let initialOption = document.createElement("option");
        initialOption.value = "";
        initialOption.text = "Select a legislature";
        initialOption.disabled = true;
        initialOption.selected = true;
        legislatureSelector.appendChild(initialOption);

        ctx.legislatures.forEach((d, i) => {
            let option = document.createElement("option");
            option.value = i;
            option.text = `Legislature no. ${d.numero} (${d.annee_debut} - ${d.annee_fin})`;
            legislatureSelector.appendChild(option);
        });

        ctx.ratio_numerator = "abstentions";
        ctx.ratio_denominator = "inscrits";


        // Seats

        svg.selectAll("circle")
            .data(ctx.seats)
            .enter()
            .append("circle")
            .attr("cx", (d) => d.x)
            .attr("cy", (d) => ctx.height - d.y)
            .attr("r", 5)
            .attr("fill", "black");


        // France map

        const proj_centered_on_france = d3.geoAlbers()
            .center([0, 46.5])     // Center of France
            .rotate([-3, 0])       // Rotation to align with the map
            .parallels([38, 50])   // Parallels for the conic projection
            .scale(2500)           // Scale of the map
            .translate([ctx.widthMap / 2, ctx.heightMap / 2]);

        const geoPathGen_centered_on_france = d3.geoPath().projection(proj_centered_on_france);
        ctx.borders_dept = svgMap.append("g").attr("id", "borders_dept")

        ctx.borders_dept.selectAll("path")
            .data(ctx.departments.features)
            .enter()
            .append("path")
            .attr("d", geoPathGen_centered_on_france)
            .attr("stroke", "black")
            .attr("class", "borders_dept")
            .attr("stroke-width", .3)
            .on("mouseover", function(d) {
                d3.select(this).attr("fill", "yellow");
            })
            .on("mouseout", function(d) {
                d3.select(this).attr("fill", "black");
            })
            .append("title")
            .text((d) => "Department " + d.properties.code + ': ' + d.properties.nom);


        // Event listener

        document.getElementById("legislatureSelector").addEventListener("change", (event) => {
            let selectedLegislatureIndex = event.target.value;
            update_blank_vote_options(ctx.legislatures[selectedLegislatureIndex].annee_debut);
            let round = document.getElementById("roundSelector").value;
            let ratio = document.getElementById("ratioSelector").value;
            drawSeats(selectedLegislatureIndex);
            depts_ratio_visualization(selectedLegislatureIndex, round, ratio);
        });

        document.getElementById("roundSelector").addEventListener("change", (event) => {
            let selectedLegislatureIndex = document.getElementById("legislatureSelector").value;
            if (selectedLegislatureIndex === "") { return; }  // no legislature selected yet
            let round = event.target.value;
            let ratio = document.getElementById("ratioSelector").value;
            depts_ratio_visualization(selectedLegislatureIndex, round, ratio);
        });

        document.getElementById("ratioSelector").addEventListener("change", (event) => {
            let selectedLegislatureIndex = document.getElementById("legislatureSelector").value;
            if (selectedLegislatureIndex === "") { return; }  // no legislature selected yet
            let round = document.getElementById("roundSelector").value;
            let ratio = document.getElementById("ratioSelector").value;
            depts_ratio_visualization(selectedLegislatureIndex, round, ratio);
        });

    }).catch((error) => {console.error("Error loading data:", error);});
}

// Blank votes were counted together with invalid votes before 2014,
// so the source has no blank-vote figures for earlier elections.
function update_blank_vote_options(year) {
    const ratioSelector = document.getElementById("ratioSelector");
    const no_blank_votes = parseInt(year) < 2014;
    for (const option of ratioSelector.options) {
        if (option.value.startsWith("blancs")) { option.disabled = no_blank_votes; }
    }
    if (no_blank_votes && ratioSelector.value.startsWith("blancs")) {
        ratioSelector.value = "abstentions,inscrits";
    }
}


function compareGroups(a, b) {
    const leftRightA = ctx.groupsInfo[a.nom]['left-right'];
    const leftRightB = ctx.groupsInfo[b.nom]['left-right'];

    if (leftRightA < leftRightB) {
        return -1;
    }
    if (leftRightA > leftRightB) {
        return 1;
    }
    return 0;
}


function drawSeats(selectedLegislatureIndex) {
    document.getElementById("infoContainer").innerHTML = "";

    const selectedLegislature = ctx.legislatures[selectedLegislatureIndex];
    const groupsData = selectedLegislature.groupes_politiques;
    groupsData.sort(compareGroups);

    let currentSeat = 0;
    for (const group of groupsData) {
        const groupName = group.nom;
        const seatsToAssign = group.nombre_sieges;
        for (let i = 0; i < seatsToAssign; i++) {
            if (currentSeat >= ctx.seats.length) {
                console.error("Not enough seats in the seats.json file");
                break;
            }
            ctx.seats[currentSeat].group = groupName;
            currentSeat++;
        }
    }

    let delay = 0;
    if (ctx.choice_made) {
        svg.selectAll("circle")
            .data(ctx.seats)
            .transition()
            .duration(114)
            .delay((d, i) => i * 5)
            .attr("fill", "black");
        delay += 3000;
    }
    ctx.choice_made = true;

    svg.selectAll("circle")
        .data(ctx.seats)
        .transition()
        .duration(1000)
        .delay((d, i) => delay + i * 5)
        .attr("fill", (d) => ctx.groupsInfo[d.group].color)
        .on("end", () => {
            svg.selectAll("circle")
                .on("mouseover", (event, d) => updateGroupInfo(selectedLegislature, d.group));
        });
}


function updateGroupInfo(selectedLegislature, groupName) {
    const groupsData = selectedLegislature.groupes_politiques;
    const groupInfo = ctx.groupsInfo[groupName];
    const nb_seats = groupsData.find(group => group.nom === groupName).nombre_sieges;

    const infoContainer = document.getElementById("infoContainer");

    let infoHTML = `
        <h3>${groupInfo.nom}</h3>
        <p><strong>Seats:</strong> ${nb_seats}</p>
    `;
    if (groupName !== 'NI' && groupName !== 'VAC') {
        infoHTML += `
            <p><strong>Political position:</strong> ${groupInfo.positionnement}</p>
            <p><strong>Ideologies:</strong> ${groupInfo.ideologie.join(', ')}</p>
        `;
    }
    infoContainer.innerHTML = infoHTML;
}


function depts_ratio_visualization(selectedLegislatureIndex, round, ratio){
    const year = ctx.legislatures[selectedLegislatureIndex].annee_debut
    const election = year + "_legi_t" + round;
    const values = ratio.split(',');
    const ratio_numerator = values[0];
    const ratio_denominator = values[1];

    ctx.departments.features.forEach(function (dept_feature) {
        let dept_code = dept_feature.properties.code;
        let dept_communes = Object.keys(ctx.elections)
            .filter((key) => key.startsWith(dept_code))
            .reduce(function(obj, key) {
                obj[key] = ctx.elections[key]['elections'][election];
                return obj;
            }, {});

        let sum_numerator = 0;
        let sum_denominator = 0;
        for (const key in dept_communes) {
            const votes = dept_communes[key];
            if (votes != undefined){
                sum_numerator += parseInt(votes[ratio_numerator]);
                sum_denominator += parseInt(votes[ratio_denominator]);
            }
        }
        dept_feature.properties['ratio'] = 100 * sum_numerator / sum_denominator;
    });

    // extracting the ratio values from the features
    var ratio_values = ctx.departments.features.map(function(feature) {
        return feature.properties.ratio;
    });
    // Calculate the min and max values
    ctx.min_ratio_of_dep = d3.min(ratio_values);
    ctx.max_ratio_of_dep = d3.max(ratio_values);

    svgMap.select('text').remove()
    svgMap.append("text")
        .attr("x", ctx.widthMap / 2)
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .style("font-size", "20px")
        .style("font-weight", "bold")
        .html("Ratio " + CATEGORY_LABELS[ratio_numerator] + " / " + CATEGORY_LABELS[ratio_denominator] + " by department"
            + "<tspan dy='1.2em' x='" + (ctx.widthMap / 2) + "'> "
            + year + " legislative elections - Round " + round + "</tspan>");

    // Define the color scale
    ctx.colorScale_ratio = d3.scaleLinear()
        .domain([
            ctx.min_ratio_of_dep,
            (ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 2,
            ctx.max_ratio_of_dep
        ])
        .range(['green', 'orange', 'red']);

    ctx.value_ratio_for_missing_values = (ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 2
    ctx.departments.features.forEach(function (dept_feature) {
        if (isNaN(dept_feature.properties.ratio)) {
            dept_feature.properties['ratio'] = ctx.value_ratio_for_missing_values;
        }
    });

    ctx.borders_dept.selectAll("title").remove(); // Remove existing title elements

    ctx.borders_dept.selectAll("path")
        .data(ctx.departments.features)
        .attr("fill", (d) => ctx.colorScale_ratio(d.properties.ratio))
        .on("mouseover", function(d) {
            d3.select(this).attr("fill", "yellow");
        })
        .on("mouseout", function(d) {
            d3.select(this).attr("fill", function(d) {return ctx.colorScale_ratio(d.properties.ratio)});
        })
        .append("title")
        .text(function(d) {
            return "Department " + d.properties.code + ': ' + d.properties.nom + ' - Ratio: ' + (d.properties.ratio).toFixed(1);
        });

    svgMap.select(".legend").remove();
    // Create a legend
    var legend = svgMap.append("g")
        .attr("class", "legend")
        .attr("transform", "translate(" + (92) + "," + (ctx.heightMap-70) + ")");

    legend.append("text")
        .attr("x", 0)
        .attr("y", -10)
        .attr("text-anchor", "start")
        .style("font-size", "14px")
        .style("font-weight", "bold")
        .text("Legend");

    // Create a gradient for the legend
    var defs = legend.append("defs");

    var gradient = defs.append("linearGradient")
        .attr("id", "legendGradient")
        .attr("x1", "0%")
        .attr("y1", "0%")
        .attr("x2", "100%")
        .attr("y2", "0%");

    gradient.selectAll("stop")
        .data([
            { offset: "0%", color: ctx.colorScale_ratio(ctx.min_ratio_of_dep) },
            { offset: "50%", color: ctx.colorScale_ratio((ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 2) },
            { offset: "100%", color: ctx.colorScale_ratio(ctx.max_ratio_of_dep) }
        ])
        .enter().append("stop")
        .attr("offset", function (d) { return d.offset; })
        .attr("stop-color", function (d) { return d.color; });

    // Append a rectangle to the legend with the gradient fill
    legend.append("rect")
        .attr("width", 150)
        .attr("height", 20)
        .style("fill", "url(#legendGradient)");
    legend.selectAll(".legend-label")
        .data([
            ctx.min_ratio_of_dep,
            (3 * ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 4,
            (ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 2,
            (ctx.min_ratio_of_dep + 3 * ctx.max_ratio_of_dep) / 4,
            ctx.max_ratio_of_dep
        ])
        .enter()
        .append("text")
        .attr("class", "legend-label")
        .attr("x", (d, i) => i * 150 / 4)
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .style("font-size", "12px")
        .text((d) => d.toFixed(1));
}


window.onload = loadData;
