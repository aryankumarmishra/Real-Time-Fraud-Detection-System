from imblearn.over_sampling import RandomOverSampler, SMOTE
from imblearn.under_sampling import RandomUnderSampler


def sampler_for(strategy, seed):
    samplers = {
        "undersampling": RandomUnderSampler(sampling_strategy=.25, random_state=seed),
        "oversampling": RandomOverSampler(sampling_strategy=.15, random_state=seed),
        "smote": SMOTE(sampling_strategy=.15, random_state=seed),
    }
    return samplers.get(strategy, "passthrough")
