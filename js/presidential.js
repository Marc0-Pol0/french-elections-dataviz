const ctx = {
    W: 600,                 // width of svg
    H: 600,                 // height of svg
    selected_election:'2022_pres_t2',                         // election currently visualised
    ratio_category:'abstentions,inscrits',                    // category of visualisation for ratio
    ratio_label:'Ratio of abstentions to registered voters',  // displayed name of the ratio
    ratio_numerator:'abstentions',                            // numerator
    ratio_denominator:'inscrits',                             // denominator
    selected_commune_code:null,                               // commune code currently visualised
    selected_commune_name:null,                               // commune name currently visualised
    selected_dept_code:null,
    selected_dept_name:null,
    selected_dept_feature:null,                               // department currently visualised
    general_info:{},                                          // {commune_code: {elections: {election: participation figures}}}
    candidates:{},                                            // {commune_code: {elections: {election: [candidate votes]}}}
    pending_loads:0,                                          // number of election data loads in progress
};

// Election data is split into one pair of files per election (built by scripts/build_data.py).
// Files are loaded on demand and merged into ctx.general_info and ctx.candidates.
const election_loads = {};

function merge_election(target, election, communes) {
    for (const code in communes) {
        if (target[code] === undefined) { target[code] = {elections: {}}; }
        target[code]['elections'][election] = communes[code];
    }
}

function load_election(election) {
    if (election_loads[election] === undefined) {
        election_loads[election] = Promise.all([
            d3.json('data/presidential/' + election + '.general.json'),
            d3.json('data/presidential/' + election + '.candidates.json'),
        ]).then(function([general, candidates]) {
            merge_election(ctx.general_info, election, general);
            merge_election(ctx.candidates, election, candidates);
        }).catch(function(error) {
            delete election_loads[election];  // allow a retry
            throw error;
        });
    }
    return election_loads[election];
}

// Loads an election and its second round (needed by the margin map)
function load_election_rounds(election) {
    const rounds = [...new Set([election, election.replace('t1', 't2')])];
    return Promise.all(rounds.map(load_election));
}

// Shows the loading message until the promise settles
function with_loading_message(promise) {
    ctx.pending_loads++;
    d3.select('#loadingMessage').style('display', null);
    return promise.finally(function() {
        ctx.pending_loads--;
        if (ctx.pending_loads == 0) { d3.select('#loadingMessage').style('display', 'none'); }
    });
}

function loadData() {
    // An array of promises for loading the data files
    const promises = [
    d3.json("data/contour-des-departements.geojson"),
    d3.json("data/contour-des-communes.geojson"),
    d3.json('data/candidate_parties.json'),
    d3.json('data/parties.json'),
    load_election_rounds(ctx.selected_election),
    ];
    update_blank_vote_options();
    with_loading_message(Promise.all(promises))  //  we run all the promises that are in array
    .then(function(data) { // waiting for them to load
        ctx.departments         =  data[0];
        ctx.communes            =  data[1];
        ctx.candidate_party     =  data[2];
        ctx.party_info          =  data[3];

    // Define a projection for France (Albers projection)
    ctx.proj_centered_on_france = d3.geoAlbers()
        .center([0, 46.5])     // Center of France
        .rotate([-3, 0])       // Rotation to align with the map
        .parallels([38, 50])   // Parallels for the conic projection
        .scale(2500)           // Scale of the map
        .translate([ctx.W / 2, ctx.H / 2]);

    ctx.geoPathGen_centered_on_france = d3.geoPath().projection(ctx.proj_centered_on_france);

    depts_margin_current_election_round2();
    depts_ratio_visualization();
    show_france_candidates();
    }).catch(function(error){console.log(error)});
};


function get_color(last_name){
    party=ctx.candidate_party["candidats"][last_name]
    color=ctx.party_info['partis'][party]['color']
    return(color)
}

function depts_ratio_visualization(){

    let borders_dept = ctx.svg_ratio_map.append("g").attr("id","borders_dept") // borders

    election = ctx.selected_election;
    var selected_election_text = d3.select("#electionSelect option[value='"+election+"']").text(); // text of the dropdown menu

    ctx.svg_ratio_map.select('text').remove()
    ctx.svg_ratio_map.append("text")
        .attr("x", ctx.W / 2)
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .style("font-size", "20px")
        .style("font-weight", "bold")
        .html(function() {
            return ctx.ratio_label + " by department <tspan dy='1.2em' x='" + (ctx.W / 2) + "'> "
                + selected_election_text + "</tspan>";
        });

    // Iterate through each feature in dataset
    ctx.departments.features.forEach(function (dept_feature) {
        let dept_code=dept_feature.properties.code
        let dept_communes = Object.keys(ctx.general_info).filter(function(key) {
            return key.startsWith(dept_code);
          }).reduce(function(obj, key) {
            // Create a new object with the filtered keys
            obj[key] = ctx.general_info[key]['elections'][election];
            return obj;
          }, {})

        let sum_numerator = 0;
        let sum_denominator = 0;
        for (const key in dept_communes) {
            const votes = dept_communes[key];
            if (votes!=undefined){
                sum_numerator += parseInt(votes[ctx.ratio_numerator]);
                sum_denominator  += parseInt(votes[ctx.ratio_denominator])
            }
        }
        dept_feature.properties['ratio']=100*sum_numerator/sum_denominator
    });

    // extracting the ratio values from the features
    var ratio_values = ctx.departments.features.map(function(feature) {
        return feature.properties.ratio;
    });
    // Calculate the min and max values
    ctx.min_ratio_of_dep = d3.min(ratio_values);
    ctx.max_ratio_of_dep = d3.max(ratio_values);


    // Define the color scale
    ctx.colorScale_ratio = d3.scaleLinear()
        .domain([ctx.min_ratio_of_dep, (ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 2, ctx.max_ratio_of_dep]).range(['green', 'orange', 'red']);

    ctx.value_ratio_for_missing_values=(ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 2

    borders_dept.selectAll("path")
        .data(ctx.departments.features)
        .enter()
        .append("path")
        .attr("d", ctx.geoPathGen_centered_on_france)
        .attr("fill", function(d) {return ctx.colorScale_ratio(d.properties.ratio)})
        .attr("stroke", "black")
        .attr("class", "borders_dept")
        .attr("stroke-width", .3)
        .on("mouseover", function(d) {
            d3.select(this).attr("fill", "yellow"); // Change color on hover
        })
        .on("mouseout", function(d) {
            d3.select(this).attr("fill", function(d) {return ctx.colorScale_ratio(d.properties.ratio)});
        })
        .on("click", function(event,d) {// event comes first so that d is the department
            ctx.selected_dept_feature=d // feature of the selected department
            ctx.selected_commune_code=null
            ctx.selected_commune_name=null
            ctx.selected_dept_code=d.properties.code
            ctx.selected_dept_name=d.properties.nom
            show_department_map(d)
            show_department_candidates(d.properties.code,d.properties.nom)
        })
        .append("title")  // Add a title element for each path
            .text(function(d) { return "Department " + d.properties.code +': '+d.properties.nom+' - Ratio: '+(d.properties.ratio).toFixed(1); });

    ctx.svg_ratio_map.select(".legend").remove();
    // Create a legend
    var legend = ctx.svg_ratio_map.append("g")
    .attr("class", "legend")
    .attr("transform", "translate(" + (50) + "," + (ctx.H-70) + ")");

    var legendTitle = legend.append("text")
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
        var legendLabels = legend.selectAll(".legend-label")
        .data([ctx.min_ratio_of_dep, (3 * ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 4, (ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 2, (ctx.min_ratio_of_dep + 3 * ctx.max_ratio_of_dep) / 4, ctx.max_ratio_of_dep])
        .enter()
        .append("text")
        .attr("class", "legend-label")
        .attr("x", function (d, i) { return i * 150 / 4; })
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .style("font-size", "12px")
        .text(function (d) { return d.toFixed(1); });
}


function depts_margin_current_election_round2(){
    // party colors

    let borders_dept = ctx.svg_margin_map.append("g").attr("id","borders_dept")

    election=ctx.selected_election;election = election.replace('t1', 't2');
    last_name_1=ctx.candidates['01001']['elections'][election][0]['nom'];last_name_2=ctx.candidates['01001']['elections'][election][1]['nom'];
    first_name_1=ctx.candidates['01001']['elections'][election][0]['prenom'];first_name_2=ctx.candidates['01001']['elections'][election][1]['prenom'];
    var selected_election_text = d3.select("#electionSelect option[value='"+election+"']").text();
    color_1=get_color(last_name_1)//'blue'
    color_2=get_color(last_name_2)//'red'
    ctx.svg_margin_map.select("text").remove()
    ctx.svg_margin_map.append("text")
        .attr("x", ctx.W / 2)
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .style("font-size", "20px")
        .style("font-weight", "bold")
        .html(function() {
            return "Margin between the two candidates <tspan dy='1.2em' x='" + (ctx.W / 2) + "'>" + selected_election_text + "</tspan>";
        });

    // Iterate through each feature in dataset
    ctx.departments.features.forEach(function (dept_feature) {
        let dept_code=dept_feature.properties.code
        let dept_communes = Object.keys(ctx.candidates).filter(function(key) {
            return key.startsWith(dept_code);
          }).reduce(function(obj, key) {
            // Create a new object with the filtered keys
            obj[key] = ctx.candidates[key]['elections'][election];
            return obj;
          }, {})

        let sum_name_1 = 0;
        let sum_name_2 = 0;
        for (const key in dept_communes) {
            const votes = dept_communes[key];
            if (votes!=undefined){
                const candidateVotes_1 = votes.find(item => item.nom == last_name_1);
                if (candidateVotes_1) {
                    sum_name_1 += candidateVotes_1.voix;
                }
                const candidateVotes_2 = votes.find(item => item.nom == last_name_2);
                if (candidateVotes_2) {
                    sum_name_2 += candidateVotes_2.voix;
                }
            }
        }
        sum_total=sum_name_1+sum_name_2
        dept_feature.properties[last_name_1]=100*sum_name_1/sum_total
        dept_feature.properties[last_name_2]=100*sum_name_2/sum_total
    });// end of forEach

    // Define the color scale
    ctx.colorScale_margin = d3.scaleLinear()
        .domain([0, 50 , 100])
        .range([color_2, 'white', color_1]);


    borders_dept.selectAll("path")
        .data(ctx.departments.features)
        .enter()
        .append("path")
        .attr("d", ctx.geoPathGen_centered_on_france)
        .attr("fill", function(d) {
            return ctx.colorScale_margin(d.properties[last_name_1])})
        .attr("stroke", "black")
        .attr("class", "borders_dept")
        .attr("stroke-width", .3)
        .on("mouseover", function(event,d) {
            d3.select(this).attr("stroke-width", 1.5);// highlighting the shape of the department

            // measuring the text for the rect width
            var textElement_1 = ctx.svg_margin_map.append("text")
                .style("font-size","14px")
                .style("fill", "transparent")
                .text(last_name_1);
            // Get the computed text length
            var textWidth_1 = textElement_1.node().getComputedTextLength();
            textElement_1.remove();
            // measuring the text for the rect width
            var textElement_2 = ctx.svg_margin_map.append("text")
            .style("font-size", "14px")
            .style("fill", "transparent")
            .text(last_name_2);
            // Get the computed text length
            var textWidth_2 = textElement_2.node().getComputedTextLength();
            textElement_2.remove();

            // assigning the rect width
            if (textWidth_1>textWidth_2) {rect_width=textWidth_1+100}
            else{rect_width=textWidth_2+100}


            var [mouseX, mouseY] = d3.pointer(event);
            ctx.svg_margin_map.append("rect")
                .attr("class", "hover-frame")
                .attr("x", function(){ if (mouseX +30+rect_width>600){rectX=mouseX-30-rect_width;return(mouseX-30-rect_width)} else {rectX=mouseX+30;return(mouseX+30)}} )
                .attr("y", function(){ if (mouseY +30+rect_width>600){rectY=mouseY-30-rect_width;return(mouseY-30-rect_width)} else {rectY=mouseY+30;return(mouseY+30)}} )
                .attr("width", rect_width )
                .attr("height", 110)
                .attr("fill", "white")
                .attr("stroke", "black")
                .attr("stroke-width", 0.8);

            var linearScale_rect_length = d3.scaleLinear().domain([0, 100]).range([0, 40]); // scale of the rects for %
            rect_width_1=linearScale_rect_length(d.properties[last_name_1])
            rect_width_2=linearScale_rect_length(d.properties[last_name_2])



            // show the department name
            ctx.svg_margin_map.append("text").attr("class", "hover-text")
                .attr("x", rectX + 10)
                .attr("y", rectY + 20)
                .attr("text-anchor", "start")
                .style("font-size", "14px")
                .style("font-weight", "bold")
                .text(d.properties.code+' '+d.properties.nom);

            // show the winner
            ctx.svg_margin_map.append("text").attr("class", "hover-text")
                .attr("x", rectX +  + 10).attr("y", rectY + 35) .attr("text-anchor", "start").style("font-size", "14px").style("font-weight", "bold").style("fill", function(){ if (d.properties[last_name_1]>d.properties[last_name_2]){return color_1}else{return color_2}})
                .text(function(){ if (d.properties[last_name_1]>d.properties[last_name_2]){return last_name_1}else{return last_name_2}});

                // show % of candidate 1 with a rect
            ctx.svg_margin_map.append("text").attr("class", "hover-text")
                .attr("x", rectX + rect_width_1 + 10).attr("y", rectY + 65) .style("font-size", "14px")
                .text(d.properties[last_name_1].toFixed(1)+" % "+last_name_1);
            ctx.svg_margin_map.append("rect").attr("class", "hover-frame")
                .attr("x", rectX).attr("y", rectY + 52).attr("width", ()=> rect_width_1).attr("height", 15).attr("fill", color_1).attr("stroke", "black").attr("stroke-width", 0.8);

            // show % of candidate 2 with a rect
            ctx.svg_margin_map.append("text").attr("class", "hover-text")
                .attr("x", rectX + rect_width_2 + 10).attr("y", rectY + 90).style("font-size", "14px")
                .text(d.properties[last_name_2].toFixed(1)+" % "+last_name_2);
            ctx.svg_margin_map.append("rect").attr("class", "hover-frame")
                .attr("x", rectX).attr("y", rectY + 77).attr("width", ()=> rect_width_2).attr("height", 15).attr("fill", color_2).attr("stroke", "black").attr("stroke-width", 0.8);

            })
        .on("mouseout", function(event,d) {
            d3.select(this).attr("stroke-width", .3);

            ctx.svg_margin_map.selectAll(".hover-frame, .hover-text").remove();
        });

    ctx.svg_margin_map.select(".legend_margin").remove();
    // Create a legend
    var legend = ctx.svg_margin_map.append("g")
    .attr("class", "legend_margin")
    .attr("transform", "translate(" + (50) + "," + (ctx.H-70) + ")");

    var legendTitle = legend.append("text")
        .attr("x", 0)
        .attr("y", -10)
        .attr("text-anchor", "start")
        .style("font-size", "14px")
        .style("font-weight", "bold")
        .text("Legend");

    // Create a gradient for the legend
    var defs = legend.append("defs");

    var gradient = defs.append("linearGradient")
        .attr("id", "legendGradient_margin")
        .attr("x1", "0%")
        .attr("y1", "0%")
        .attr("x2", "100%")
        .attr("y2", "0%");

    gradient.selectAll("stop").attr("class",'margin')
        .data([
            { offset: "0%", color: color_1 },
            { offset: "50%", color: 'white' },
            { offset: "100%", color: color_2 }
        ])
        .enter().append("stop")
        .attr("offset", function (d) { return d.offset; })
        .attr("stop-color", function (d) { return d.color; });

    // Append a rectangle to the legend with the gradient fill
    legend.append("rect")
        .attr("width", 150)
        .attr("height", 20)
        .style("fill", "url(#legendGradient_margin)");
    var legendLabels = legend.selectAll(".legend-label")
        .data([100, 0, 100])
        .enter()
        .append("text")
        .attr("class", "legend-label")
        .attr("x", function (d, i) { return i * 150 / 2; })
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .style("font-size", "12px")
        .text(function (d) { return Math.round(d); });

    legend.append("text")
        .attr("x", -5)
        .attr("y", 50)
        .attr("text-anchor", "start")
        .style("font-size", "12px")
        .text(last_name_1);
    legend.append("text")
        .attr("x", 155)
        .attr("y", 50)
        .attr("text-anchor", "end")
        .style("font-size", "12px")
        .text(last_name_2);
}


function updateElection() {
    ctx.svg_candidate_map.selectAll('g').remove()
    ctx.svg_candidate_map.select('text').remove()
    ctx.svg_candidate_map.select(".legend").remove();
    ctx.svg_candidate_card.selectAll('text').remove()
    ctx.svg_candidate_card.selectAll('image').remove()

    // Get the selected election from the dropdown menu
    var selectedElection = document.getElementById("electionSelect").value;
    ctx.selected_election=selectedElection
    update_blank_vote_options()

    with_loading_message(load_election_rounds(selectedElection)).then(function() {
        if (ctx.selected_election != selectedElection) { return; }  // another election was selected meanwhile

        depts_ratio_visualization()
        if(ctx.selected_dept_feature!=null){ show_department_map(ctx.selected_dept_feature)}

        if (ctx.selected_commune_code!=null){
            show_commune_candidates(ctx.selected_commune_code,ctx.selected_commune_name)

        }
        else if (ctx.selected_dept_code!=null){
            show_department_candidates(ctx.selected_dept_code,ctx.selected_dept_name)
        }
        else {
            show_france_candidates()
        };

        depts_margin_current_election_round2()
    }).catch(function(error){console.log(error)});
}

// Blank votes were counted together with invalid votes before 2014,
// so the source has no blank-vote figures for earlier elections.
function update_blank_vote_options() {
    const no_blank_votes = parseInt(ctx.selected_election.slice(0, 4)) < 2014;
    d3.selectAll('#visSelect option')
        .filter(function() { return this.value.startsWith('blancs'); })
        .property('disabled', no_blank_votes);
    if (no_blank_votes && ctx.ratio_numerator == 'blancs') {
        document.getElementById('visSelect').value = 'abstentions,inscrits';
        read_ratio_selection();
    }
}

function read_ratio_selection() {
    var selectedOption = d3.select("#visSelect option:checked");
    ctx.ratio_label = selectedOption.text();

    // Get the selected ratio from the dropdown menu
    ctx.ratio_category = document.getElementById("visSelect").value;
    var values = ctx.ratio_category.split(',');
    ctx.ratio_numerator   =values[0];
    ctx.ratio_denominator =values[1];
}

function updateVis() {
    ctx.svg_candidate_map.selectAll('g').remove()
    ctx.svg_candidate_map.select('text').remove()
    ctx.svg_candidate_map.select(".legend").remove();
    ctx.svg_candidate_card.selectAll('text').remove()
    ctx.svg_candidate_card.selectAll('image').remove()

    read_ratio_selection();

    depts_ratio_visualization()
    if(ctx.selected_dept_feature!=null){ show_department_map(ctx.selected_dept_feature)}
}




function show_department_candidates(dept_code,dept_name){// dept_code / dept_name of the department feature
    // Initialize a variable to store the total votes for each candidate.
    // Loop through each code and get the relevant data.

    let data = [];
    for (var code in ctx.candidates) {
        if (code.startsWith(dept_code)){
            if (ctx.candidates[code]['elections'][ctx.selected_election]!=undefined){

                var commune_candidates = ctx.candidates[code]['elections'][ctx.selected_election];
                data=data.concat(commune_candidates)
            }
        }

    }


    let groupedData = {};
    data.forEach(item => {
        const key = `${item.nom},${item.prenom}`;
        if (!groupedData[key]) {
            groupedData[key] = 0;
        }
        groupedData[key] += item.voix;
    });
    // Convert the groupedData object into an array of objects
    const dept_candidates = Object.entries(groupedData).map(([key, value]) => {
        const [nom, prenom] = key.split(',');
        return { voix: value, nom, prenom };
      });
    var selected_election_text = d3.select("#electionSelect option:checked").text();

    ctx.svg_bar_chart.select('text').remove()
    ctx.svg_bar_chart.append("text")
        .attr("x", 100)
        .attr("y", 45)
        .attr("text-anchor", "start")
        .style("font-size", "20px")
        .style("font-weight", "bold")
        .text( dept_code +' '+dept_name+ ": candidates in the "+selected_election_text);



    ctx.svg_bar_chart.selectAll("g").remove();
    // Create a group element for the bar chart
    ctx.barChartGroup = ctx.svg_bar_chart.append("g")
        .attr("id", "barChartGroup")
        .attr("transform", "translate(" + (100) + "," + 100 + ")");


    // Extract relevant data for the bar chart
    var barChartData = dept_candidates.map(function (candidate) {
        return {
            nom: candidate.nom,
            prenom: candidate.prenom,
            voix: parseFloat(candidate.voix)
        };
    });
    // Sort the data by 'voix' in descending order
    barChartData.sort(function (a, b) {
        return b.voix - a.voix;
    });

    // Define the dimensions for the bar chart
    var barChartWidth = 2*ctx.W-200;
    var barChartHeight = ctx.H -250;

    // Define x and y scales
    var x = d3.scaleBand().range([0, barChartWidth]).padding(0.7); // padding = fraction of the bandwidth used as spacing
    var y = d3.scaleLinear().range([barChartHeight, 0]);

    // Map data to the scales
    x.domain(barChartData.map(function (d) { return d.prenom + " " + d.nom; }));
    y.domain([0, d3.max(barChartData, function (d) { return d.voix; })]);

    // Update existing bars
    var bars = ctx.barChartGroup.selectAll(".bar").data(barChartData);

    // Update the x-axis
    ctx.barChartGroup.selectAll(".axis").remove(); // Remove existing axis
    ctx.barChartGroup.append("g")
        .attr("class", "axis")
        .attr("transform", "translate(0," + barChartHeight + ")")
        .call(d3.axisBottom(x));
    // Rotate x-axis labels for better visibility
    ctx.barChartGroup.selectAll(".axis text")
        .attr("transform", "rotate(-45)")
        .style("text-anchor", "end");

    // Update the y-axis
    const yAxisSelection = ctx.barChartGroup.append("g")
        .attr("class", "axis")
        .call(d3.axisLeft(y));

    // Append horizontal grid lines
    ctx.barChartGroup.append("g")
        .attr("class", "grid")
        .call(d3.axisLeft(y)
            .tickSize(-barChartWidth)
            .tickFormat("")
    );
    // Enter new bars
    bars.enter().append("rect")
        .attr("class", "bar")
        .attr("x", function (d) { return x(d.prenom + " " + d.nom); })
        .attr("width", x.bandwidth())
        .attr("y", function (d) { return y(d.voix); })
        .attr("height", function (d) { return barChartHeight - y(d.voix); })
        .attr("fill", function (d) { return get_color(d.nom); })
        .on("mouseover", function(d) {
            d3.select(this).attr("fill", "black"); // Change color on hover
        })
        .on("mouseout", function(d) {
            d3.select(this).attr("fill", function (d) {
                return get_color(d.nom); })

        })
        .on("click", function(event,d) {// event comes first so that d is the candidate
            // Handle click event, e.g., display additional information or perform an action
            show_candidate_card(d.nom, d.prenom);
            candidate_votes_visualization(d.nom, d.prenom);
        })


}

function show_commune_candidates(code,name){
    var commune_elections = ctx.candidates[code]["elections"]
    var candidates =commune_elections[ctx.selected_election]
    var selected_election_text = d3.select("#electionSelect option:checked").text();

    ctx.svg_bar_chart.select('text').remove()
    ctx.svg_bar_chart.append("text")
        .attr("x", 100)
        .attr("y", 45)
        .attr("text-anchor", "start")
        .style("font-size", "20px")
        .style("font-weight", "bold")
        .text( code +' '+ name + ": candidates in the "+selected_election_text);



    ctx.svg_bar_chart.selectAll("g").remove();
    // Create a group element for the bar chart
    ctx.barChartGroup = ctx.svg_bar_chart.append("g").attr("id", "barChartGroup").attr("transform", "translate(" + (100) + "," + 100 + ")");

    // Extract relevant data for the bar chart
    var barChartData = candidates.map(function (candidate) {
        return {
            nom: candidate.nom,
            prenom: candidate.prenom,
            voix: parseFloat(candidate.voix)
        };
    });
    // Sort the data by 'voix' in descending order
    barChartData.sort(function (a, b) {
        return b.voix - a.voix;
    });

    // Define the dimensions for the bar chart
    var barChartWidth = 2*ctx.W-200;
    var barChartHeight = ctx.H -250;

    // Define x and y scales
    var x = d3.scaleBand().range([0, barChartWidth]).padding(0.7); // padding = fraction of the bandwidth used as spacing
    var y = d3.scaleLinear().range([barChartHeight, 0]);

    // Map data to the scales
    x.domain(barChartData.map(function (d) { return d.prenom + " " + d.nom; }));
    y.domain([0, d3.max(barChartData, function (d) { return d.voix; })]);

    // Update existing bars
    var bars = ctx.barChartGroup.selectAll(".bar").data(barChartData);

    // Update the x-axis
    ctx.barChartGroup.selectAll(".axis").remove(); // Remove existing axis
    ctx.barChartGroup.append("g")
        .attr("class", "axis")
        .attr("transform", "translate(0," + barChartHeight + ")")
        .call(d3.axisBottom(x));
    // Rotate x-axis labels for better visibility
    ctx.barChartGroup.selectAll(".axis text")
        .attr("transform", "rotate(-45)")
        .style("text-anchor", "end");

    // Update the y-axis
    const yAxisSelection = ctx.barChartGroup.append("g")
        .attr("class", "axis")
        .call(d3.axisLeft(y));

    // Append horizontal grid lines
    ctx.barChartGroup.append("g")
        .attr("class", "grid")
        .call(d3.axisLeft(y)
            .tickSize(-barChartWidth)
            .tickFormat("")
    );
    // Enter new bars
    bars.enter().append("rect")
        .attr("class", "bar")
        .attr("x", function (d) { return x(d.prenom + " " + d.nom); })
        .attr("width", x.bandwidth())
        .attr("y", function (d) { return y(d.voix); })
        .attr("height", function (d) { return barChartHeight - y(d.voix); })
        .attr("fill", function (d) { return get_color(d.nom); })
        .on("mouseover", function(d) {
            d3.select(this).attr("fill", "black"); // Change color on hover
        })
        .on("mouseout", function(d) {
            d3.select(this).attr("fill", function (d) { return get_color(d.nom); })

        })
        .on("click", function(event,d) {// event comes first so that d is the candidate
            // Handle click event, e.g., display additional information or perform an action
            show_candidate_card(d.nom,d.prenom);
            candidate_votes_visualization(d.nom, d.prenom);
        })

}

function show_france_candidates(){
    // Initialize a variable to store the total votes for each candidate.
    // Loop through each code and get the relevant data.

    let data = [];
    for (var code in ctx.candidates) {
        if (ctx.candidates[code]['elections'][ctx.selected_election]!=undefined){

                var commune_candidates = ctx.candidates[code]['elections'][ctx.selected_election];
                data=data.concat(commune_candidates)
        }


    }
    let groupedData = {};
    data.forEach(item => {
        const key = `${item.nom},${item.prenom}`;
        if (!groupedData[key]) {
            groupedData[key] = 0;
        }
        groupedData[key] += item.voix;
    });
    // Convert the groupedData object into an array of objects
    const france_candidates = Object.entries(groupedData).map(([key, value]) => {
        const [nom, prenom] = key.split(',');
        return { voix: value, nom, prenom };
      });

    var selected_election_text = d3.select("#electionSelect option:checked").text();

    ctx.svg_bar_chart.select('text').remove()
    ctx.svg_bar_chart.append("text")
        .attr("x", 100)
        .attr("y", 45)
        .attr("text-anchor", "start")
        .style("font-size", "20px")
        .style("font-weight", "bold")
        .text( "France: candidates in the "+selected_election_text);



    ctx.svg_bar_chart.selectAll("g").remove();
    // Create a group element for the bar chart
    ctx.barChartGroup = ctx.svg_bar_chart.append("g").attr("id", "barChartGroup").attr("transform", "translate(" + (100) + "," + 100 + ")");


    // Extract relevant data for the bar chart
    var barChartData = france_candidates.map(function (candidate) {
        return {
            nom: candidate.nom,
            prenom: candidate.prenom,
            voix: parseFloat(candidate.voix)
        };
    });
    // Sort the data by 'voix' in descending order
    barChartData.sort(function (a, b) {
        return b.voix - a.voix;
    });

    // Define the dimensions for the bar chart
    var barChartWidth = 2*ctx.W-200;
    var barChartHeight = ctx.H -250;

    // Define x and y scales
    var x = d3.scaleBand().range([0, barChartWidth]).padding(0.7); // padding = fraction of the bandwidth used as spacing
    var y = d3.scaleLinear().range([barChartHeight, 0]);

    // Map data to the scales
    x.domain(barChartData.map(function (d) { return d.prenom + " " + d.nom; }));
    y.domain([0, d3.max(barChartData, function (d) { return d.voix; })]);

    // Update existing bars
    var bars = ctx.barChartGroup.selectAll(".bar").data(barChartData);

    // Update the x-axis
    ctx.barChartGroup.selectAll(".axis").remove(); // Remove existing axis
    ctx.barChartGroup.append("g")
        .attr("class", "axis")
        .attr("transform", "translate(0," + barChartHeight + ")")
        .call(d3.axisBottom(x));
    // Rotate x-axis labels for better visibility
    ctx.barChartGroup.selectAll(".axis text")
        .attr("transform", "rotate(-45)")
        .style("text-anchor", "end");

    // Update the y-axis
    const yAxisSelection = ctx.barChartGroup.append("g")
        .attr("class", "axis")
        .call(d3.axisLeft(y));

    // Append horizontal grid lines
    ctx.barChartGroup.append("g")
        .attr("class", "grid")
        .call(d3.axisLeft(y)
            .tickSize(-barChartWidth)
            .tickFormat("")
    );
    // Enter new bars
    bars.enter().append("rect")
        .attr("class", "bar")
        .attr("x", function (d) { return x(d.prenom + " " + d.nom); })
        .attr("width", x.bandwidth())
        .attr("y", function (d) { return y(d.voix); })
        .attr("height", function (d) { return barChartHeight - y(d.voix); })
        .attr("fill", function (d) { return get_color(d.nom); })
        .on("mouseover", function(d) {
            d3.select(this).attr("fill", "black"); // Change color on hover
        })
        .on("mouseout", function(d) {
            d3.select(this).attr("fill", function (d) {
                return get_color(d.nom); })

        })
        .on("click", function(event,d) {// event comes first so that d is the candidate
            // Handle click event, e.g., display additional information or perform an action
            show_candidate_card(d.nom,d.prenom);
            candidate_votes_visualization(d.nom, d.prenom);
        })


}

function show_department_map(d){ // d = department feature

    ctx.svg_dept_map.select('g').remove();
    let borders_comm = ctx.svg_dept_map.append("g").attr("id","borders_comm") // borders

    // Get the bounding box
    let boundingBox = d3.geoBounds(d.geometry);
    // Calculate the vertical ((latitude range)) and horizontal (longitude range ) extension
    let verticalExtension = boundingBox[0][1] - boundingBox[1][1];
    let horizontalExtension = boundingBox[0][0] - boundingBox[1][0];
    let name=d.properties.nom
    let code =d.properties.code;
    // Calculate the centroid of the department
    let center_of_dept = d3.geoCentroid(d.geometry);
    if (code=='2A'){center_of_dept=[9.206354692532747, 42.394191339965275]}// adjustment for Corse-du-Sud
    // the center is always slightly shifted along x
    center_of_dept[0]=center_of_dept[0]-3

    election=ctx.selected_election;
    var selected_election_text = d3.select("#electionSelect option[value='"+election+"']").text();

    ctx.svg_dept_map.select('text').remove()
    ctx.svg_dept_map.append("text")
        .attr("x", ctx.W / 2)
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .style("font-size", "20px")
        .style("font-weight", "bold")
        .html(function() {
            return ctx.ratio_label+ "<tspan dy='1.2em' x='" + (ctx.W / 2)
                + "'>  Department: " + name + "</tspan><tspan dy='1.2em' x='" + (ctx.W / 2)
                + "'> " + selected_election_text + "</tspan>";
        });

    // removing previous department
    borders_comm.selectAll("path").remove();
    // fetching the communes of the department
    dept_commune_features=ctx.communes.features.filter(function(commune_feature){
        if (parseInt(commune_feature.properties.code.slice(0, 2)      )==parseInt(code)){
            return(commune_feature)
        }
    });

    dept_commune_features.forEach(function (commune_feature) {
        let ratio = ctx.value_ratio_for_missing_values

        if (ctx.general_info[commune_feature.properties.code]!=undefined){
            if(ctx.general_info[commune_feature.properties.code]['elections'][election]!=undefined){
            let the_commune = ctx.general_info[commune_feature.properties.code]['elections'][election]

            ratio = 100*the_commune[ctx.ratio_numerator]/the_commune[ctx.ratio_denominator];}}

        // adding the selected ratio to the properties
        commune_feature.properties.ratio=ratio;
    }
    );// end of forEach

    // extracting the ratio values from the features
    var ratio_values = dept_commune_features.map(function(feature) {
        return feature.properties.ratio;
    });
    //Calculate the min and max values
    var minRatio_of_dept = d3.min(ratio_values);
    var maxRatio_of_dept = d3.max(ratio_values);

    // Calculate the scale based on the vertical extension and horizontal extension
    let scale = Math.abs(20000 / verticalExtension);
    if (Math.abs(horizontalExtension)<1){scale = Math.abs(16000 / verticalExtension);} // if too wide horizontally, reduce the scale
    if (code=='2A'){scale=13383.40959}// adjustment for Corse-du-Sud
    // Define a projection centered on the department (Albers projection)
    ctx.dept_proj = d3.geoAlbers()
        .center(center_of_dept)// Center ON DEPT
        .rotate([-3, 0])       // Rotation to align with the map
        .parallels([38, 50])   // Parallels for the conic projection
        .scale(scale)          // Scale of the map
        .translate([ctx.W / 2, ctx.H / 2]);

    let dept_geoPathGen = d3.geoPath().projection(ctx.dept_proj);

    borders_comm.selectAll("path")
        .data(dept_commune_features)
        .enter()
        .append("path")
        .attr("d", dept_geoPathGen)
        .attr("fill", function(d) {return ctx.colorScale_ratio(d.properties.ratio)})
        .attr("stroke", "black")
        .attr("class", "borders_comm")
        .attr("stroke-width", .3)
        .on("mouseover", function(d) {
            d3.select(this).attr("fill", "yellow"); // Change color on hover
        })
        .on("mouseout", function(d) {
            d3.select(this).attr("fill", function(d) { return ctx.colorScale_ratio(d.properties.ratio)});
        })
        .on("click", function(event,d) {// event comes first so that d is the commune
            // Handle click event, e.g., display additional information or perform an action
            ctx.selected_dept_code=null
            ctx.selected_dept_name=null
            ctx.selected_commune_code = d.properties.code
            ctx.selected_commune_name  = d.properties.nom
            show_commune_candidates(d.properties.code,d.properties.nom)
        })
        .append("title")  // Add a title element for each path
            .text(function(d) {
                return (d.properties.code+ ' '+d.properties.nom+ '  Ratio: '+(d.properties.ratio).toFixed(1)  )});

    ctx.svg_dept_map.select(".legend").remove();
    // Create a legend
    var legend = ctx.svg_dept_map.append("g")
    .attr("class", "legend")
    .attr("transform", "translate(" + (50) + "," + (ctx.H-70) + ")");

    var legendTitle = legend.append("text")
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
        var legendLabels = legend.selectAll(".legend-label")
        .data([ctx.min_ratio_of_dep, (3 * ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 4, (ctx.min_ratio_of_dep + ctx.max_ratio_of_dep) / 2, (ctx.min_ratio_of_dep + 3 * ctx.max_ratio_of_dep) / 4, ctx.max_ratio_of_dep])
        .enter()
        .append("text")
        .attr("class", "legend-label")
        .attr("x", function (d, i) { return i * 150 / 4; })
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .style("font-size", "12px")
        .text(function (d) { return d.toFixed(1); });

}


function getTextWidth(text) {
    // returns the width of the text
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context.font = '14px Arial';
    const width = context.measureText(text).width;
    return width;
}


function back_to_france_candidates() {
    ctx.selected_dept_code=null;
    ctx.selected_dept_name=null;
    ctx.selected_commune_code=null;
    ctx.selected_commune_name=null;
    show_france_candidates()
}


function candidate_votes_visualization(candidate_last_name,candidate_first_name){

    let borders_dept = ctx.svg_candidate_map.append("g").attr("id","borders_dept") // borders

    election=ctx.selected_election;
    var selected_election_text = d3.select("#electionSelect option[value='"+election+"']").text(); // text of the dropdown menu

    ctx.svg_candidate_map.select('text').remove()// for the update
    ctx.svg_candidate_map.append("text")
        .attr("x", ctx.W / 2)
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .style("font-size", "20px")
        .style("font-weight", "bold")
        .html(function() {
            return "Votes for " + candidate_first_name + ' ' + candidate_last_name+ " by department <tspan dy='1.2em' x='" + (ctx.W / 2) + "'> " + selected_election_text + "</tspan>";
        });
    // Iterate through each feature in dataset
    ctx.departments.features.forEach(function (dept_feature) {
        let dept_code=dept_feature.properties.code
        let dept_communes = Object.keys(ctx.candidates).filter(function(key) {
            return key.startsWith(dept_code);
        }).reduce(function(obj, key) {
            // Create a new object with the filtered keys
            obj[key] = ctx.candidates[key]['elections'][election];
            return obj;
        }, {})


        let candidate_sum=0
        for (const key in dept_communes) {

            const votes = dept_communes[key];
            if (votes!=undefined){
                let candidateVotes = votes.find(item => item.nom == candidate_last_name);
                if (candidateVotes) {

                    candidate_sum += candidateVotes.voix;

                }
            }
        }
        dept_feature.properties[candidate_last_name+"$"]=candidate_sum;
    });// end of forEach

    // extracting the vote values from the features
    var candidate_values = ctx.departments.features.map(function(feature) {
        return feature.properties[candidate_last_name+"$"];
    });

    // Calculate the min and max values
    min_candidate = d3.min(candidate_values);
    max_candidate = d3.max(candidate_values);
    // Define the color scale
    candidate_colorScale = d3.scaleLinear()
        .domain([0, max_candidate]).range(['white', get_color(candidate_last_name)]);

    borders_dept.selectAll("path")
        .data(ctx.departments.features)
        .enter()
        .append("path")
        .attr("d", ctx.geoPathGen_centered_on_france)
        .attr("fill", function(d) {
            return candidate_colorScale(d.properties[candidate_last_name+"$"])})
        .attr("stroke", "black")
        .attr("class", "borders_dept")
        .attr("stroke-width", .3)
        .append("title")  // Add a title element for each path
        .text(function(d) { return "Department " + d.properties.code +' '+d.properties.nom+' Votes for '+candidate_last_name+': '  +d.properties[candidate_last_name+"$"]; });

    ctx.svg_candidate_map.select(".legend").remove();
    // Create a legend
    var legend = ctx.svg_candidate_map.append("g")
    .attr("class", "legend")
    .attr("transform", "translate(" + (50) + "," + (ctx.H-70) + ")");

    var legendTitle = legend.append("text")
        .attr("x", 0)
        .attr("y", -10)
        .attr("text-anchor", "start")
        .style("font-size", "14px")
        .style("font-weight", "bold")
        .text("Legend");

    // Create a gradient for the legend
    var defs = legend.append("defs");

    var gradient = defs.append("linearGradient")
        .attr("id", "legendGradient_candi")
        .attr("x1", "0%")
        .attr("y1", "0%")
        .attr("x2", "100%")
        .attr("y2", "0%");

    gradient.selectAll("stop")
        .data([
            { offset: "0%", color: 'white' },
            { offset: "100%", color: get_color(candidate_last_name) }
        ])
        .enter().append("stop")
        .attr("offset", function (d) { return d.offset; })
        .attr("stop-color", function (d) { return d.color; });

    // Append a rectangle to the legend with the gradient fill
    legend.append("rect")
        .attr("width", 150)
        .attr("height", 20)
        .style("fill", "url(#legendGradient_candi)");
    var legendLabels = legend.selectAll(".legend-label")
        .data([0, "Max votes"])
        .enter()
        .append("text")
        .attr("class", "legend-label")
        .attr("x", function (d, i) { return i * 150 ; })
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .style("font-size", "12px")
        .text(function (d) { return d; });

}



function wrapText(text, maxWidth) {
    // splits a sentence into several lines according to the maximum width
    const words = text.split(' ');
    let currentLine = '';
    let lines = [];
    words.forEach((word) => {
      const testLine = currentLine + (currentLine === '' ? '' : ' ') + word;
      const testWidth = getTextWidth(testLine);

      if (testWidth <= maxWidth) {
        currentLine = testLine;
      } else {
        lines.push(currentLine);
        currentLine = word;
      }
    });
    lines.push(currentLine);
    return lines;
  }

function show_candidate_card(last_name, first_name){
    ctx.svg_candidate_card.selectAll('text').remove()
    ctx.svg_candidate_card.selectAll('image').remove()
    ctx.svg_candidate_card.innerHTML = '';
    // Specify the image file name
    var imageName = last_name + '_' + first_name[0] + '.jpg';

    // Set the base path to the folder containing the image

    var Path = "img/candidates/"+imageName.toLowerCase();
    Path =Path.normalize('NFD').replace(/[̀-ͯ]/g, '');

    // Append the image to the SVG
    ctx.svg_candidate_card.append("image")
        .attr("xlink:href", Path)
        .attr("width", "319") // Set the width of the image
        .attr("height", "450") // Set the height of the image
        .attr("x", "20") // Set the x-coordinate of the image
        .attr("y", "20"); // Set the y-coordinate of the image

    party=ctx.candidate_party["candidats"][last_name]
    party_details=ctx.party_info["partis"][party]
    let maxWidth = 200; // Maximum width for the party description


    x_start   = 360
    y_start = 50
    // candidate name
    ctx.svg_candidate_card.append('text').attr('x', 20)
    .attr('y', 500)
    .attr('font-family', 'Arial').style("font-size", "32px")
    .style("font-weight", "bold")
    .attr('fill', 'black')
    .html(function() {
        return last_name+" <tspan dy='1.2em' x='" + (20) + "'> " + first_name + "</tspan>";
    });


    // party name _ title
    ctx.svg_candidate_card.append('text').attr('x', x_start)
    .attr('y', y_start)
    .attr('font-family', 'Arial').style("font-size", "20px")
    .style("font-weight", "bold")
    .attr('fill', 'black').text('Party:');
    // party name _ value
    const longText = party_details['nom']
    const wrappedLines = wrapText(longText, maxWidth);
    const textElement = ctx.svg_candidate_card.append('text')
        .attr('x', x_start)
        .attr('y', y_start+30)
        .attr('font-family', 'Arial')
        .attr('font-size', 14)
        .attr('fill', 'black');
    wrappedLines.forEach((line, index) => {
        textElement.append('tspan')
            .attr('x', x_start)
            .attr('dy', index === 0 ? '0' : '1.2em')
            .text(line);
    });
    // political position _ title
    ctx.svg_candidate_card.append('text').attr('x', x_start)
    .attr('y', y_start+100)
    .attr('font-family', 'Arial').style("font-size", "20px")
    .style("font-weight", "bold")
    .attr('fill', 'black').text('Political position:');
    // political position _ value
    const longText_2 = party_details['positionnement']
    const wrappedLines_2 = wrapText(longText_2, maxWidth);
    const textElement_2 = ctx.svg_candidate_card.append('text')
        .attr('x', x_start)
        .attr('y', y_start+130)
        .attr('font-family', 'Arial')
        .attr('font-size', 14)
        .attr('fill', 'black');
    wrappedLines_2.forEach((line, index) => {
        textElement_2.append('tspan')
            .attr('x', x_start)
            .attr('dy', index === 0 ? '0' : '1.2em')
            .text(line);
    });

    // ideology _ title
    ctx.svg_candidate_card.append('text').attr('x', x_start)
        .attr('y', y_start+200)
        .attr('font-family', 'Arial').style("font-size", "20px")
        .style("font-weight", "bold")
        .attr('fill', 'black').text('Ideologies:');
    // ideology _ value
    party_details["ideologie"].forEach(function(ideology,i){
        ctx.svg_candidate_card.append('text')
            .attr('x', x_start)
            .attr('y',y_start+230 + i * 25)
            .attr('font-family', 'Arial')
            .attr('font-size', 14)
            .attr('fill', 'black')
            .text('• ' + party_details["ideologie"][i]);
    })



}

function createViz() {
    console.log("Using D3 v" + d3.version);

    ctx.svg_ratio_map = d3.select("#main").append("svg");
    ctx.svg_ratio_map.attr("width", ctx.W);
    ctx.svg_ratio_map.attr("height", ctx.H);
    ctx.svg_ratio_map.attr("class", "main-svg");// Add a CSS class
    // Create the second SVG element to the right
    ctx.svg_dept_map = d3.select("#main").append("svg");
    ctx.svg_dept_map.attr("width", ctx.W);  // Set half of the width
    ctx.svg_dept_map.attr("height", ctx.H);
    ctx.svg_dept_map.attr("id", "svgdept");
    ctx.svg_dept_map.attr("class", "dept-svg");
    // Create a third SVG element below the first two
    ctx.svg_bar_chart = d3.select("#main").append("svg");
    ctx.svg_bar_chart.attr("width", 2*ctx.W);
    ctx.svg_bar_chart.attr("height", ctx.H);
    ctx.svg_bar_chart.attr("id", "svgBelow");
    ctx.svg_bar_chart.attr("class", "below-svg");
    // Create a fourth SVG element
    ctx.svg_margin_map = d3.select("#main").append("svg");
    ctx.svg_margin_map.attr("width", ctx.W);
    ctx.svg_margin_map.attr("height", ctx.H);
    ctx.svg_margin_map.attr("class", "margins-svg");
    //
    ctx.svg_candidate_card = d3.select("#main").append("svg");
    ctx.svg_candidate_card.attr("width", ctx.W);
    ctx.svg_candidate_card.attr("height", ctx.H);
    ctx.svg_candidate_card.attr("class", "candi-svg");

    ctx.svg_candidate_map = d3.select("#main").append("svg");
    ctx.svg_candidate_map.attr("width", ctx.W);
    ctx.svg_candidate_map.attr("height", ctx.H);
    ctx.svg_candidate_map.attr("class", "candi-svg_2");

    loadData();
};
