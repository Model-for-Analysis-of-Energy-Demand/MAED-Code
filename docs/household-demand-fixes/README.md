# Two fixes to household demand in MAED-D

These changes correct two errors found in MAED-D 2.0.0. Each is its own commit, so they can be reviewed and merged separately.

| | Fix 1: energy unit | Fix 2: number of households |
|---|---|---|
| **What is wrong** | Household inputs in MJ, kcal, kgoe or kBTU are calculated as if they were kWh | After an edit, the demography screen calculates some rows from the values before the edit |
| **Cases affected** | Cases in PJ, Tcal, Mtoe or GBTU | Cases where the urban share, population or population growth was edited |
| **Size of the error** | 8.76 times too low (GBTU: 8760 times) | Depends on the edit; up to 22% in the Kilifi County cases |
| **File changed** | `app/calculation/maedd_calculation.php` | `app/economic/economic_demography.js` |
| **Change** | 1 line replaced by 9 | 4 lines added |

MAED shows no warning in either case.

## Fix 1: household demand follows the energy unit

### What is wrong with the current code

*File: `app/calculation/maedd_calculation.php`. Line numbers are those of the original file.*

**MAED asks the user for one unit, then calculates as if the numbers were in another.** The unit shown on the input screens depends on the energy unit of the case (`$energyUnit` in `general.php`): kWh for GWyr, MJ for PJ, kcal for Tcal, kgoe for Mtoe and kBTU for GBTU. Line 128 sets the factor used for households, whatever the energy unit is:

```php
$unittypedefault=0.114155251141553;
```

This number is 1/8.76, which turns TWh into GWyr. It is right only when the inputs are in kWh and the results in GWyr. In a PJ case the inputs are already in MJ, so no such factor is needed, but the results are still divided by 8.76.

The factor is then used in two places:

- **Line 1440** (`$unittype=$unittypedefault;`) applies it to all household energy use: space heating, water heating, cooking, air conditioning, appliances and lighting.
- **Line 1878** (the same statement) applies it to space heating and air conditioning in services.

The other sectors use `$unittype` as set in lines 129 to 147, which does depend on the energy unit. So in one case, households are in the wrong unit while industry and transport are not, and the total adds them together.

**A worked example.** Sierra Leone base case, 2018, in PJ. Households in this year use only electricity, so their demand can be worked out by hand as dwellings x share electrified x electricity use per dwelling:

- Urban: 0.660324 million x 53.2% x 4856.38 MJ = 1706 million MJ = 1.706 PJ
- Rural: 0.759897 million x 6.4% x 2124.67 MJ = 103 million MJ = 0.103 PJ
- Total: **1.809 PJ**

MAED gives **0.207 PJ**, which is 1.809 / 8.76.

**Cases affected.** Every case in PJ, Tcal or Mtoe (8.76 times too low) and in GBTU (8760 times too low). Cases in GWyr are right.

### The change

`$unittypedefault` is now set from the energy unit. The inputs are multiplied by millions of dwellings (or of m2) and divided by 1000, which leaves these factors:

| Energy unit | Input per dwelling | Million x input / 1000 | Factor before | Factor now |
|---|---|---|---|---|
| GWyr | kWh | TWh | 1/8.76 | 1/8.76 |
| PJ | MJ | PJ | 1/8.76 | 1 |
| Tcal | kcal | Tcal | 1/8.76 | 1 |
| Mtoe | kgoe | Mtoe | 1/8.76 | 1 |
| GBTU | kBTU | 1000 GBTU | 1/8.76 | 1000 |

For units other than GWyr these are the values `$unittype` already has. Household heat loss rates are entered in units 1000 times smaller (Wh, kJ, cal, goe, BTU), and the code already divides them by a further 1000, so the same factor is right for them.

The Sierra Leone example now gives 1.809 PJ.

## Fix 2: the demography screen uses the new values

### What is wrong with the current code

*File: `app/economic/economic_demography.js`. Line numbers are those of the original file.*

**After an edit, some rows are calculated from the values before the edit.** The `cellEditEnded` handler goes through the rows of the screen from top to bottom. It copies each row into a variable, then calculates the row's new value and writes it to the screen, but it never puts the new value in the variable. Rows further down use the variable, so they get the old value.

**Rural share.** When the urban share is changed:

| Step | Line | What happens |
|---|---|---|
| 1 | 183 | `UrbanRural[y]` is set to the rural share on the screen, which is still the **old** one |
| 2 | 190 | The new rural share (100 - urban share) is written to the screen, but not to `UrbanRural[y]` |
| 3 | 196 | The number of rural households is calculated with `UrbanRural[y]`, the **old** share |

**Population.** When the population or its growth rate is changed, the same happens with `Pop[y]`. Line 166 stores the old population, and lines 220, 225 and 231 write the new one to the screen only. The numbers of urban and rural households, the active labour force and the population inside large cities are then calculated with the old population.

**A worked example.** 11.04 million people, 40% urban, 5 persons per rural household. The user changes the urban share to 50%:

| | On the screen | Should be |
|---|---|---|
| Rural share | 50% | 50% |
| Rural households | 1.325 million (11.04 x **60%** / 5) | 1.104 million (11.04 x **50%** / 5) |

**Why it matters.** The numbers of households are saved with the case, and the calculation uses them for all household demand. Everything the user typed looks right on the screen, so the error is easy to miss. A later edit of another number in the same or an earlier year corrects it, but nothing tells the user that this is needed.

**Cases affected.** Any case where one of these edits was the last one made for a year. The Kilifi County cases show it. The saved numbers of rural households in 2070 do not agree with the population, rural share and household size saved in the same case:

| Case | Error in rural households, 2070 |
|---|---|
| Baseline | 2.1% too low |
| Low | 9.0% too low |
| High | 22.0% too high |

### The change

The new values are also stored in the variables as soon as they are calculated: `UrbanRural[y]` after line 190, and `Pop[y]` after lines 220, 225 and 231. Nothing else is changed.

## Checking the changes

Two small checks are included. Both use MAED's own code and need no other packages. Run them from the main folder of the repository:

```
php docs/household-demand-fixes/check_energy_units.php
node docs/household-demand-fixes/check_demography_screen.js
```

- **check_energy_units.php** calculates temporary copies of Demo MAEDD in all five energy units, and compares 211 household and service results with the GWyr case.
- **check_demography_screen.js** runs the screen's code on a simple stand-in for the grid. It makes four edits and compares the calculated rows with the inputs.

| Check | Original code | Corrected code |
|---|---|---|
| Energy units, GWyr | all 211 right | all 211 right |
| Energy units, each of the other four | all 211 wrong | all 211 right |
| Demography screen | 17 numbers wrong | all right |

To see the first check fail, put back the original `maedd_calculation.php` and run it again. The second can be given the path of another copy of `economic_demography.js`. They were run with PHP 7.4.7, as supplied with MAED 2.0.0, and Node 24.

## After installing the fixes

Existing cases are not corrected automatically:

- **Cases not in GWyr** need to be calculated again.
- **Cases with an edited population or urban share** need the demography screen brought up to date first. Enter the persons per rural household for the second year again, with the same value. This calculates all the rows again for that year and the later ones. If the urban share of the first year was edited, do the same for the first year. Then save and calculate the case.

Users may want to know that published results from these cases can change.

## Related problems, not changed here

These were found at the same time. They are left out because they need a decision by the MAED team.

1. **The GDP unit is ignored when the energy unit is not GWyr.** `$unittype` depends on the GDP unit only in GWyr cases, so the other cases are always calculated as if GDP were in billions.
2. **The GDP unit changes passenger transport in GWyr cases.** Passenger transport does not depend on GDP, but its energy use is multiplied by the same `$unittype`. Changing the GDP unit of Demo MAEDD from Million to Billion makes the energy use of urban passenger transport 1000 times higher, with the same passenger-km.
3. **Demo MAEDD seems to have the wrong GDP unit.** It is set to Million, but GDP (54.13), population (24.28 million) and GDP per person (2229.87) agree only if GDP is in billions.
