from sklearn.ensemble import IsolationForest
from sklearn.neighbors import LocalOutlierFactor
from sklearn.svm import OneClassSVM
from ml.preprocessing import pipeline_for


def anomaly_specs(config):
    seed = config["seed"]
    return [
        ("isolation_forest", "Isolation Forest",
         pipeline_for(IsolationForest(n_estimators=config["isolation_trees"],
                                      random_state=seed, n_jobs=1)), config["isolation_rows"]),
        ("local_outlier_factor", "Local Outlier Factor",
         pipeline_for(LocalOutlierFactor(n_neighbors=20, novelty=True, n_jobs=1)), config["lof_rows"]),
        ("one_class_svm", "One-Class SVM",
         pipeline_for(OneClassSVM(nu=.02, gamma="scale")), config["svm_rows"]),
    ]
